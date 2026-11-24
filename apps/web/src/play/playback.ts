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
  measurements: { event: string; startMs: number; durationMs: number }[] = [];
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
  freeze(value: boolean): void {
    this.fx.freeze(value);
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
    const labels: string[] = [];
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (!event) continue;
      labels.push(event.type);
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
          this.shell.sound.play('land');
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
            this.shell.sound.play('rise');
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
    this.measurements = [];
    const origin = performance.now();
    return stages.map((stage, index) => async () => {
      const start = performance.now();
      const measurement = {
        event: labels[index] ?? 'unknown',
        startMs: start - origin,
        durationMs: 0,
      };
      this.measurements.push(measurement);
      try {
        await stage();
      } finally {
        measurement.durationMs = performance.now() - start;
      }
    });
  }
  private async event(event: GameEvent, t: Timing, reduced: boolean): Promise<void> {
    switch (event.type) {
      case 'MoveCommitted': {
        this.stage = 'slide';
        this.shell.sound.play('slide');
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
        this.shell.sound.play(wave > 1 ? 'cascade' : 'energize', wave);
        const lights: Phaser.GameObjects.Image[] = [];
        for (const id of event.payload.removedBarIds) {
          const bar = this.bars.get(id);
          if (!bar) continue;
          const light = this.scene.add
            .image(bar.x, bar.y, bar.texture.key)
            .setOrigin(0)
            .setDisplaySize(bar.displayWidth, bar.displayHeight)
            .setBlendMode('ADD')
            .setTint(0xffe9bb)
            .setAlpha(0)
            .setDepth(8);
          lights.push(light);
          this.temporary.add(light);
        }
        await this.tween(lights, { alpha: 0.75 }, t.charge);
        const sweeps = event.payload.rowIndices.map((row) => {
          const sweep = this.scene.add
            .image(-25, row * CELL + 40, 'dot')
            .setDisplaySize(42, 110)
            .setBlendMode('ADD')
            .setAlpha(t.sweep ? 1 : 0)
            .setDepth(10);
          this.temporary.add(sweep);
          return sweep;
        });
        await this.tween(sweeps, { x: 670 }, t.sweep, 'Linear');
        if (wave >= 2) {
          this.shell.combo(wave);
          this.stage = 'cascade';
        } else this.stage = 'clear-burst';
        this.shell.reward(event.payload.pointsAwarded);
        this.shell.sound.play('clear');
        for (const id of event.payload.removedBarIds) {
          const bar = this.bars.get(id);
          if (!bar) continue;
          const tint = parseInt(
            COLORS[Number(bar.texture.key.split('-')[1]) % 5]?.slice(1) ?? 'ffc66d',
            16,
          );
          for (let cell = 0; cell < Math.round(bar.displayWidth / CELL); cell++)
            this.fx.burst(bar.x + (cell + 0.5) * CELL, bar.y + 40, tint, wave, t, reduced);
          if (!reduced) this.fx.ring(bar.x + bar.displayWidth / 2, bar.y + 40, t);
        }
        await Promise.all([
          this.tween(lights, { alpha: 0 }, t.clear),
          this.tween(
            event.payload.removedBarIds.flatMap((id) => {
              const bar = this.bars.get(id);
              return bar ? [bar] : [];
            }),
            { alpha: 0 },
            t.clear,
          ),
        ]);
        for (const id of event.payload.removedBarIds) {
          this.bars.get(id)?.destroy();
          this.bars.delete(id);
        }
        for (const item of [...lights, ...sweeps]) {
          item.destroy();
          this.temporary.delete(item);
        }
        break;
      }
      case 'ScoreChanged':
        this.shell.setScore(event.payload.to);
        break;
      case 'LevelChanged':
        this.shell.sound.play('level');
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
        this.shell.sound.play('over');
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
