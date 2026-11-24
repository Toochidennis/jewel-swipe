import type * as Phaser from 'phaser';
import type { GameEvent, RowDefinition } from '@prismline/game-contracts';
import { CELL, jewel } from '../game/jewels';
import { COLORS } from '../art/textures';
import { Effects } from '../fx/effects';
import type { Timing } from '../fx/timing';
import type { GameShell } from '../game/shell';
type Values = Record<string, number>;
export class PlaybackCancelled extends Error {}
type Tween = (
  targets: object | object[],
  values: Values,
  duration: number,
  ease?: string,
) => Promise<void>;
/** Only combines adjacent transcript instructions. It never derives gameplay destinations. */
export class Playback {
  private readonly fx: Effects;
  private generation = 0;
  private readonly temporary = new Set<Phaser.GameObjects.GameObject>();
  stage = 'idle';
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly bars: Map<number, Phaser.GameObjects.Image>,
    private readonly shell: GameShell,
    private readonly board: Phaser.GameObjects.Container,
    private readonly preview: (row: RowDefinition | null) => void,
    private readonly animate: Tween,
  ) {
    this.fx = new Effects(scene);
  }
  clear(): void {
    this.generation++;
    this.fx.clear();
    for (const item of this.temporary) item.destroy();
    this.temporary.clear();
    this.stage = 'idle';
  }
  destroy(): void {
    this.clear();
    this.fx.destroy();
  }
  private async tween(
    targets: object | object[],
    values: Values,
    duration: number,
    ease?: string,
  ): Promise<void> {
    const generation = this.generation;
    await this.animate(targets, values, duration, ease);
    if (generation !== this.generation) throw new PlaybackCancelled();
  }
  stages(events: readonly GameEvent[], t: Timing, reduced: boolean): (() => Promise<void>)[] {
    const stages: (() => Promise<void>)[] = [];
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (!event) continue;
      if (event.type === 'BarsFell') {
        const falls = new Map<number, { from: number; to: number; start: number; end: number }>();
        let tick = 0;
        while (events[i]?.type === 'BarsFell') {
          const e = events[i];
          if (e?.type !== 'BarsFell') break;
          for (const move of e.payload.moves) {
            const previous = falls.get(move.blockId);
            falls.set(move.blockId, {
              from: previous?.from ?? move.fromY,
              to: move.toY,
              start: previous?.start ?? tick,
              end: tick,
            });
          }
          tick++;
          i++;
        }
        i--;
        stages.push(async () => {
          this.stage = 'falling';
          const total = Math.min(t.fallMax, t.fallMin + ((tick - 1) * (t.fallMax - t.fallMin)) / 8);
          // A shared tick clock preserves synchronous ordering and prevents an upper bar
          // catching a lower bar that vacates support on an earlier transcript tick.
          const clock = { value: 0 };
          const listener = () => {
            for (const [id, f] of falls) {
              const sprite = this.bars.get(id);
              if (!sprite) continue;
              const p = Math.max(0, Math.min(1, (clock.value - f.start) / (f.end - f.start + 1)));
              sprite.y = (f.from + (f.to - f.from) * p * p) * CELL;
            }
          };
          this.scene.events.on('update', listener);
          try {
            await this.tween(clock, { value: tick }, total, 'Linear');
            listener();
          } finally {
            this.scene.events.off('update', listener);
          }
          await Promise.all(
            [...falls].map(async ([id, f]) => {
              const s = this.bars.get(id);
              if (!s) return;
              s.y = f.to * CELL;
              this.fx.land(s.x + s.displayWidth / 2, s.y + CELL, t, reduced);
              if (t.squash) {
                const sy = s.scaleY,
                  sx = s.scaleX;
                s.setOrigin(0, 1);
                s.y += CELL;
                await this.tween(s, { scaleY: sy * 0.94, scaleX: sx * 1.02 }, t.squash / 2);
                await this.tween(s, { scaleY: sy, scaleX: sx }, t.squash / 2);
                s.setOrigin(0);
                s.y = f.to * CELL;
              }
            }),
          );
        });
      } else if (event.type === 'BoardShiftedUp' && events[i + 1]?.type === 'RowInserted') {
        const insert = events[++i];
        if (insert?.type === 'RowInserted')
          stages.push(async () => {
            this.stage = 'rising-row';
            this.preview(null);
            const entering = insert.payload.bars.map((bar) => {
              const s = jewel(this.scene, bar).setPosition(bar.x * CELL, 800);
              this.board.add(s);
              this.bars.set(bar.id, s);
              return s;
            });
            const pulse = this.scene.add
              .rectangle(
                320,
                16,
                640,
                32,
                0xff7185,
                [...this.bars.values()].some((s) => s.y <= 160) ? 0.12 : 0,
              )
              .setDepth(9);
            this.temporary.add(pulse);
            const crop = () => {
              for (const sprite of entering)
                sprite.setCrop(
                  0,
                  0,
                  sprite.frame.realWidth,
                  sprite.frame.realHeight * Math.max(0, Math.min(1, (800 - sprite.y) / CELL)),
                );
            };
            crop();
            this.scene.events.on('update', crop);
            try {
              await Promise.all([
                this.tween(entering, { y: 9 * CELL }, t.rise),
                ...event.payload.barIds.map((id, index) => {
                  const s = this.bars.get(id);
                  const row = event.payload.toRows[index];
                  return s && row !== undefined
                    ? this.tween(s, { y: row * CELL }, t.rise)
                    : Promise.resolve();
                }),
                this.tween(pulse, { alpha: 0 }, t.rise),
              ]);
            } finally {
              this.scene.events.off('update', crop);
            }
            for (const sprite of entering) sprite.setCrop();
            pulse.destroy();
            this.temporary.delete(pulse);
          });
      } else stages.push(() => this.event(event, t, reduced));
    }
    return stages;
  }
  private async event(event: GameEvent, t: Timing, reduced: boolean): Promise<void> {
    switch (event.type) {
      case 'MoveCommitted': {
        this.stage = 'slide';
        const s = this.bars.get(event.payload.blockId);
        if (s) {
          const streak = this.scene.add
            .image(s.x + s.displayWidth / 2, s.y + 40, 'dot')
            .setDisplaySize(s.displayWidth, 18)
            .setTint(0x43d4d0)
            .setAlpha(t.shake ? 0.16 : 0);
          this.temporary.add(streak);
          await Promise.all([
            this.tween(s, { x: event.payload.toX * CELL }, t.slide),
            this.tween(streak, { alpha: 0 }, t.slide),
          ]);
          streak.destroy();
          this.temporary.delete(streak);
        }
        break;
      }
      case 'RowsCleared': {
        this.stage = event.payload.waveIndex > 1 ? 'cascade-charge' : 'clear';
        const wave = event.payload.waveIndex;
        const glow = this.scene.add.graphics().setDepth(8).setAlpha(0);
        this.temporary.add(glow);
        for (const row of event.payload.rowIndices)
          glow
            .fillStyle(0xffc66d, 0.22 * Math.min(1.6, 1 + (wave - 1) * 0.3))
            .fillRect(0, row * CELL, 640, CELL)
            .lineStyle(2, 0xffe5a3, 0.8)
            .strokeRect(1, row * CELL + 1, 638, CELL - 2);
        await this.tween(glow, { alpha: 1 }, t.charge);
        const sweep = this.scene.add
          .image(-30, (event.payload.rowIndices[0] ?? 9) * CELL + 40, 'dot')
          .setDisplaySize(80, 80)
          .setAlpha(t.sweep ? 0.6 : 0)
          .setDepth(9);
        this.temporary.add(sweep);
        await this.tween(sweep, { x: 680 }, t.sweep);
        if (wave >= 2) {
          this.shell.combo(wave);
          this.stage = 'cascade';
          await this.tween(glow, { alpha: 0.7 }, t.hold);
        }
        this.shell.reward(event.payload.pointsAwarded);
        if (wave >= 3 && t.shake && !reduced) {
          this.scene.tweens.add({
            targets: this.board,
            x: 1.3,
            duration: t.shake / 4,
            yoyo: true,
            repeat: 1,
            onComplete: () => this.board.setPosition(0, 0),
          });
        }
        await Promise.all(
          event.payload.removedBarIds.map(async (id) => {
            const s = this.bars.get(id);
            if (!s) return;
            const cell = s.x / CELL;
            await this.tween(s, { alpha: 0.95 }, cell * t.stagger);
            this.fx.burst(
              s.x + s.displayWidth / 2,
              s.y + 40,
              parseInt(COLORS[Number(s.texture.key.split('-')[1]) % 5]?.slice(1) ?? 'ffc66d', 16),
              wave,
              t,
              reduced,
            );
            if (!reduced) this.fx.ring(s.x + s.displayWidth / 2, s.y + 40, t);
            await this.tween(s, { alpha: 0 }, t.clear);
            s.destroy();
            this.bars.delete(id);
          }),
        );
        await this.tween(glow, { alpha: 0 }, t.charge);
        for (const item of [glow, sweep]) {
          item.destroy();
          this.temporary.delete(item);
        }
        break;
      }
      case 'ScoreChanged':
        this.shell.setScore(event.payload.to);
        break;
      case 'LevelChanged':
        this.shell.levelChanged(event.payload.toLevel);
        break;
      case 'PreviewLocked':
        this.preview(event.payload.rowDefinition);
        break;
      case 'DeadlockDetected':
        this.shell.message('No blocks can slide. Advance the next row to continue.');
        break;
      case 'GameEnded': {
        this.stage = 'game-over';
        this.shell.message('Top row occupied');
        const fatal = [...this.bars.values()].filter((s) => s.y === 0);
        for (const sprite of fatal) sprite.setTint(0xff7185);
        if (t.over) {
          await this.tween(fatal, { alpha: 0.55 }, t.over / 2);
          await this.tween(fatal, { alpha: 1 }, t.over / 2);
        }
        break;
      }
      case 'BoardShiftedUp':
      case 'RowInserted':
      case 'BarsFell':
      case 'TurnStarted':
      case 'RowAdvanced':
      case 'DeadlockCleared':
        break;
    }
  }
}
