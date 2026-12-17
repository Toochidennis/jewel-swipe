import type * as Phaser from 'phaser';
import type { EffectArea, GameEvent, RowDefinition } from '@prismline/game-contracts';
import { CELL, jewel } from '../game/jewels';
import { COLORS } from '../art/textures';
import { Effects } from '../fx/effects';
import { SPECIAL_LIGHT_SCALE, TIMING, type Timing } from '../fx/timing';
import type { GameShell } from '../game/shell';
import { specialTexture, SPECIAL_ART } from '../art/specials';
import { drawTargetFrame, type LightPoint } from '../fx/special-effects';
import { ignite } from '../fx/gem-life';
import { SpecialBursts } from '../fx/special-bursts';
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
  private readonly bursts: SpecialBursts;
  private generation = 0;
  private readonly temporary = new Set<Phaser.GameObjects.GameObject>();
  private readonly departed = new Map<number, LightPoint>();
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
    this.fx = new Effects(scene, board);
    this.bursts = new SpecialBursts(scene, board);
  }
  freeze(value: boolean): void {
    this.fx.freeze(value);
    this.bursts.freeze(value);
  }
  clear(): void {
    this.generation++;
    this.fx.clear();
    this.bursts.clear();
    for (const item of this.temporary) item.destroy();
    this.temporary.clear();
    this.departed.clear();
    this.stage = 'idle';
  }
  destroy(): void {
    this.clear();
    this.fx.destroy();
    this.bursts.destroy();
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
    this.departed.clear();
    const stages: (() => Promise<void>)[] = [];
    const labels: string[] = [];
    const totalPoints = events.reduce(
      (sum, e) => sum + (e.type === 'ScoreChanged' ? e.payload.delta : 0),
      0,
    );
    let popupShown = false;
    const rise =
      events.some((event) => event.type === 'RowsCleared') || t === TIMING.reduced
        ? t.rise
        : t.rise * 1.8;
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (!event) continue;
      labels.push(event.type);
      if (event.type === 'BarsFell') {
        const falls = new Map<number, { from: number; to: number }>();
        while (events[i]?.type === 'BarsFell') {
          const e = events[i];
          if (e?.type !== 'BarsFell') break;
          for (const move of e.payload.moves) {
            const previous = falls.get(move.blockId);
            falls.set(move.blockId, {
              from: previous?.from ?? move.fromY,
              to: move.toY,
            });
          }
          i++;
        }
        i--;
        // Keep measurement labels aligned with the grouped stages.
        stages.push(async () => {
          this.stage = 'falling';
          if (t === TIMING.reduced) {
            const sprites = [...falls.keys()].flatMap((id) => {
              const sprite = this.bars.get(id);
              return sprite ? [sprite] : [];
            });
            await this.tween(sprites, { alpha: 0 }, t.fallMin / 2);
            for (const [id, f] of falls) {
              const sprite = this.bars.get(id);
              if (sprite) sprite.y = f.to * CELL;
            }
            await this.tween(sprites, { alpha: 1 }, t.fallMin / 2);
            return;
          }
          const rows = Math.max(0, ...[...falls.values()].map((f) => f.to - f.from));
          const total = Math.min(t.fallMax, t.fallMin * rows);
          // One distance curve for the whole phase. Transcript tick-start delays are
          // simulation details; only the first fromY and last toY are rendered.
          const clock = { value: 0 };
          const landed = new Set<number>();
          const listener = () => {
            const distance = rows ? (clock.value * clock.value) / rows : 0;
            for (const [id, f] of falls) {
              const sprite = this.bars.get(id);
              if (!sprite) continue;
              sprite.y = Math.min(f.from + distance, f.to) * CELL;
              if (sprite.y === f.to * CELL && !landed.has(id)) {
                landed.add(id);
                this.shell.sound.play('land');
                this.fx.land(sprite.x + sprite.displayWidth / 2, sprite.y + CELL, t, reduced);
              }
            }
          };
          this.scene.events.on('update', listener);
          try {
            await this.tween(clock, { value: rows }, total, 'Linear');
            listener();
          } finally {
            this.scene.events.off('update', listener);
          }
          for (const [id, f] of falls) {
            const s = this.bars.get(id);
            if (!s) continue;
            s.y = f.to * CELL;
          }
          if (t.shake) {
            await Promise.all(
              [...falls].map(async ([id, f]) => {
                const sprite = this.bars.get(id);
                if (!sprite) return;
                // Compress into the landing surface, then recover without overshoot.
                await this.tween(
                  sprite,
                  { displayHeight: CELL - 1, y: f.to * CELL + 1 },
                  16 * (t.fallMin / TIMING.normal.fallMin),
                  'Sine.easeOut',
                );
                await this.tween(
                  sprite,
                  { displayHeight: CELL, y: f.to * CELL },
                  24 * (t.fallMin / TIMING.normal.fallMin),
                  'Sine.easeOut',
                );
              }),
            );
          }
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
            if (t === TIMING.reduced) {
              const shifted = event.payload.barIds.flatMap((id) => {
                const sprite = this.bars.get(id);
                return sprite ? [sprite] : [];
              });
              for (const sprite of entering) sprite.alpha = 0;
              await this.tween(shifted, { alpha: 0 }, t.rise / 2);
              for (const [index, id] of event.payload.barIds.entries()) {
                const sprite = this.bars.get(id),
                  row = event.payload.toRows[index];
                if (sprite && row !== undefined) sprite.y = row * CELL;
              }
              for (const bar of insert.payload.bars) {
                const sprite = this.bars.get(bar.id);
                if (sprite) sprite.y = bar.y * CELL;
              }
              await this.tween([...shifted, ...entering], { alpha: 1 }, t.rise / 2);
              return;
            }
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
                ...insert.payload.bars.map((bar) => {
                  const sprite = this.bars.get(bar.id);
                  return sprite ? this.tween(sprite, { y: bar.y * CELL }, rise) : Promise.resolve();
                }),
                ...event.payload.barIds.map((id, index) => {
                  const s = this.bars.get(id);
                  const row = event.payload.toRows[index];
                  return s && row !== undefined
                    ? this.tween(s, { y: row * CELL }, rise)
                    : Promise.resolve();
                }),
                this.tween(pulse, { alpha: 0 }, rise),
              ]);
            } finally {
              this.scene.events.off('update', crop);
            }
            for (const sprite of entering) sprite.setCrop();
            pulse.destroy();
            this.temporary.delete(pulse);
          });
      } else
        stages.push(() => {
          const popup = event.type === 'RowsCleared' && !popupShown;
          if (popup) popupShown = true;
          return this.event(event, t, reduced, popup ? totalPoints : undefined);
        });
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
        // accept() has already counted the whole turn into the lifetime profile.
        // Reveal its Player Level once, before the final silent HUD reconciliation.
        if (index === stages.length - 1) this.shell.syncProfile();
      } finally {
        measurement.durationMs = performance.now() - start;
        if (index === stages.length - 1) this.stage = 'idle';
      }
    });
  }
  private async event(
    event: GameEvent,
    t: Timing,
    reduced: boolean,
    turnPoints?: number,
  ): Promise<void> {
    switch (event.type) {
      case 'MoveCommitted': {
        this.stage = 'slide';
        this.shell.sound.play('slide');
        const s = this.bars.get(event.payload.blockId);
        if (s) {
          if (t === TIMING.reduced) {
            await this.tween(s, { alpha: 0 }, t.slide / 2);
            s.x = event.payload.toX * CELL;
            await this.tween(s, { alpha: 1 }, t.slide / 2);
            break;
          }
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
        for (const id of event.payload.removedBarIds) this.remember(id);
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
          const cracks = this.scene.add
            .image(bar.x, bar.y, `cracks-${Math.round(bar.displayWidth / CELL)}`)
            .setOrigin(0)
            .setDisplaySize(bar.displayWidth, bar.displayHeight)
            .setTint(
              parseInt(COLORS[Number(bar.texture.key.split('-')[1]) % 5]?.slice(1) ?? 'ffffff', 16),
            )
            .setBlendMode('ADD')
            .setAlpha(0)
            .setDepth(9);
          lights.push(cracks);
          this.temporary.add(cracks);
          lights.push(light);
          this.temporary.add(light);
        }
        const gentle = t === TIMING.reduced;
        await this.tween(lights, { alpha: gentle ? 0.3 : 0.75 }, t.charge);
        const sweeps = event.payload.rowIndices.map((row) => {
          const sweep = this.scene.add
            .image(-40, row * CELL + 40, 'dot')
            .setDisplaySize(100, 30)
            .setBlendMode('ADD')
            .setAlpha(t.sweep ? 1 : 0)
            .setDepth(10);
          this.temporary.add(sweep);
          return sweep;
        });
        // Reference charge: brighten, then mute the completed row before release.
        const removed = event.payload.removedBarIds.flatMap((id) => {
          const bar = this.bars.get(id);
          return bar ? [bar] : [];
        });
        await Promise.all([
          this.tween(lights, { alpha: gentle ? 0.15 : 0.08 }, t.sweep),
          this.tween(removed, { alpha: gentle ? 0.7 : 0.42 }, t.sweep),
          this.tween(sweeps, { x: 680, alpha: gentle ? 0 : 1 }, t.sweep, 'Linear'),
        ]);
        if (wave >= 2) {
          this.shell.combo(wave, event.payload.rowIndices[0]);
          this.stage = 'cascade';
        } else this.stage = 'clear-burst';
        if (turnPoints !== undefined)
          this.shell.reward(turnPoints, event.payload.rowIndices[0], [...this.bars.values()]);
        this.shell.sound.play('clear', wave);
        for (const id of event.payload.removedBarIds) {
          const bar = this.bars.get(id);
          if (!bar) continue;
          const tint = parseInt(
            COLORS[Number(bar.texture.key.split('-')[1]) % 5]?.slice(1) ?? 'ffc66d',
            16,
          );
          for (let cell = 0; cell < Math.round(bar.displayWidth / CELL); cell++)
            this.fx.burst(bar.x + (cell + 0.5) * CELL, bar.y + 40, tint, wave, t, reduced);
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
      case 'SpecialActivated': {
        this.stage = `special-${event.payload.kind}`;
        // The stone flares and the whole board answers. The bar has usually been cleared
        // already, so its last position comes from the transcript replay (point()).
        if (t !== TIMING.reduced) {
          const at = this.point(event.payload.blockId);
          // A short buzz on phones that support it: a heavier one for a first-order special.
          if (this.shell.preferences.value.vibration)
            globalThis.navigator?.vibrate?.(event.payload.depth === 1 ? [18, 40, 28] : 14);
          ignite(this.scene, this.board, at, event.payload.kind, t.slide * 6, this.temporary);
          this.bursts.boardWave(
            event.payload.kind,
            at,
            SPECIAL_ART[event.payload.kind].color,
            [...this.bars.values()]
              .filter((bar) => bar.active)
              .map((bar) => ({ x: bar.x + bar.displayWidth / 2, y: bar.y + CELL / 2 })),
            t.slide * 3 * SPECIAL_LIGHT_SCALE,
            reduced,
            event.payload.depth,
          );
        }
        break;
      }
      case 'SpecialTargeted': {
        const p = event.payload;
        this.stage = `special-${p.kind}`;
        const targets = p.targetBarIds.map((id) => this.point(id));
        if (t !== TIMING.reduced)
          this.specialBurst(p.area, this.point(p.blockId), targets, t, reduced);
        await this.light(
          t,
          (g, progress) =>
            drawTargetFrame(
              g,
              p.area,
              this.point(p.blockId),
              targets,
              progress,
              t === TIMING.reduced,
            ),
          t === TIMING.reduced ? 1 : SPECIAL_LIGHT_SCALE,
        );
        break;
      }
      case 'BonusAwarded': {
        const p = event.payload;
        this.stage = `special-${p.source}`;
        const origin = p.blockId === null ? { x: 320, y: 340 } : this.point(p.blockId);
        const color = p.source === 'resonance' ? 0xe7b7ff : SPECIAL_ART[p.source].color;
        if (t !== TIMING.reduced) this.bursts.bonus(p.source, origin, color, t.slide * 3, reduced);
        const title =
          p.source === 'resonance'
            ? 'Resonance combo'
            : p.source[0]?.toUpperCase() + p.source.slice(1);
        await Promise.all([
          this.pop(`${title} +${p.points}`, origin, color, t, p.source),
          this.light(t, (g, progress) => {
            const gentle = t === TIMING.reduced;
            const r = gentle ? 30 : 8 + progress * (p.source === 'resonance' ? 100 : 55);
            const a = Math.sin(progress * Math.PI) * 0.65;
            g.clear().lineStyle(2, color, a);
            if (p.source === 'surge') {
              for (let i = 0; i < 3; i++)
                g.strokeEllipse(origin.x, origin.y, r * 2, r * (0.6 + i * 0.4));
            } else if (p.source === 'bounty') {
              g.strokeEllipse(
                origin.x,
                origin.y,
                gentle ? 40 : 40 * Math.abs(Math.cos(progress * Math.PI)),
                48,
              );
            } else if (p.source === 'resonance') {
              g.strokeCircle(origin.x, origin.y, r).strokeCircle(origin.x, origin.y, r * 0.72);
            } else {
              for (let i = 0; i < 6; i++) {
                const angle = (i * Math.PI) / 3;
                g.lineBetween(
                  origin.x + Math.cos(angle) * r * 0.5,
                  origin.y + Math.sin(angle) * r * 0.5,
                  origin.x + Math.cos(angle) * r,
                  origin.y + Math.sin(angle) * r,
                );
              }
            }
          }),
        ]);
        break;
      }
      case 'BarsRemovedByEffect': {
        this.stage = 'special-shatter';
        await this.light(
          t,
          (g, progress) => {
            g.clear();
            for (const removal of event.payload.removals) {
              const source = this.point(removal.byBlockId),
                target = this.point(removal.blockId);
              g.lineStyle(1.5, 0xb8e9ff, (1 - progress) * 0.4).lineBetween(
                source.x,
                source.y,
                target.x,
                target.y,
              );
            }
          },
          0.3,
        );
        await this.shatter(
          event.payload.removals.map((r) => r.blockId),
          t,
          reduced,
        );
        break;
      }
      case 'BarsPulled': {
        this.stage = 'special-magnet';
        const p = event.payload;
        if (t !== TIMING.reduced)
          this.bursts.magnet(
            { x: (p.anchorX + 0.5) * CELL, y: (p.row + 0.5) * CELL },
            SPECIAL_ART.magnet.color,
            p.moves.length * t.slide * 2,
            reduced,
          );
        // The event's move order is significant; no inferred packing or targets.
        for (const move of p.moves) {
          const bar = this.bars.get(move.blockId);
          if (!bar) continue;
          const targetX = move.toX * CELL;
          if (t === TIMING.reduced) {
            await this.tween(bar, { alpha: 0.25 }, t.slide / 2);
            bar.x = targetX;
            await this.tween(bar, { alpha: 1 }, t.slide / 2);
          } else
            await Promise.all([
              this.tween(bar, { x: targetX }, t.slide * 2, 'Sine.easeInOut'),
              this.light(
                t,
                (g, progress) => {
                  const x = (p.anchorX + 0.5) * CELL,
                    y = (p.row + 0.5) * CELL;
                  g.clear().lineStyle(2, 0xffa8d3, Math.sin(progress * Math.PI) * 0.45);
                  for (let i = 0; i < 3; i++)
                    g.strokeEllipse(x, y, 40 + i * 35 + (1 - progress) * 35, 25 + i * 15);
                },
                0.65,
              ),
            ]);
        }
        break;
      }
      case 'BountiesAged': {
        this.stage = 'special-bounty-age';
        const sprites = event.payload.bars.flatMap(({ blockId, toAge }) => {
          const bar = this.bars.get(blockId);
          if (!bar) return [];
          const length = Math.round(bar.displayWidth / CELL) as 1 | 2 | 3 | 4;
          bar.setTexture(
            specialTexture(this.scene, {
              length,
              styleId: Number(bar.texture.key.split('-')[1]),
              special: 'bounty',
              bountyAge: toAge,
            }),
          );
          return [bar];
        });
        await this.tween(sprites, { alpha: 0.7 }, t.slide / 2);
        await this.tween(sprites, { alpha: 1 }, t.slide / 2);
        break;
      }
      case 'GuardianCharged':
        this.stage = 'special-guardian-charge';
        this.shell.setGuardian(1);
        if (t !== TIMING.reduced)
          this.bursts.guardian(
            this.point(event.payload.blockId),
            SPECIAL_ART.guardian.color,
            t.slide * 3,
            reduced,
            false,
          );
        await this.pop(
          'Shield charged',
          this.point(event.payload.blockId),
          SPECIAL_ART.guardian.color,
          t,
          'guardian',
        );
        break;
      case 'GuardianSpent':
        this.stage = 'special-guardian-save';
        this.shell.setGuardian(0);
        if (t !== TIMING.reduced)
          this.bursts.guardian(
            { x: 320, y: 40 },
            SPECIAL_ART.guardian.color,
            t.slide * 3,
            reduced,
            true,
          );
        await this.light(t, (g, progress) => {
          const gentle = t === TIMING.reduced,
            x = gentle ? 320 : progress * 680;
          g.clear();
          for (const [width, alpha] of [
            [110, 0.04],
            [60, 0.12],
            [12, 0.7],
          ] as const)
            g.lineStyle(width, 0xb1edff, Math.sin(progress * Math.PI) * alpha).lineBetween(
              x,
              4,
              x,
              76,
            );
        });
        await this.shatter(event.payload.removedBarIds, t, reduced);
        break;
      case 'RunRevived':
        // CR-005: the second chance lifts the stone look and clears the top rows.
        this.stage = 'revive';
        this.shell.surface.classList.remove('petrified');
        await this.light(t, (g, progress) => {
          g.clear();
          for (const [width, alpha] of [
            [90, 0.06],
            [40, 0.16],
            [10, 0.7],
          ] as const)
            g.lineStyle(width, 0xb1edff, Math.sin(progress * Math.PI) * alpha).lineBetween(
              0,
              progress * 240,
              640,
              progress * 240,
            );
        });
        await this.shatter(event.payload.removedBarIds, t, reduced);
        break;
      case 'SpecialFizzled': {
        this.stage = `special-fizzle-${event.payload.reason}`;
        const labels = {
          NO_TARGET: 'No target',
          DEPTH_LIMIT: 'Chain limit',
          CAP_REACHED: 'Surge cap',
          GUARDIAN: 'Shield protected',
          REVIVE: 'Cleared',
        };
        await this.pop(
          labels[event.payload.reason],
          this.point(event.payload.blockId),
          0xb7b0d1,
          t,
          event.payload.reason,
        );
        break;
      }
      case 'LevelChanged':
        this.shell.sound.play('level');
        break;
      case 'PreviewLocked':
        this.preview(event.payload.rowDefinition);
        this.shell.encounter(event.payload.rowDefinition);
        break;
      case 'DeadlockDetected':
        this.shell.message('No blocks can slide. Advance the next row to continue.');
        break;
      case 'GameEnded': {
        this.stage = 'game-over';
        this.shell.sound.play('over');
        this.shell.message('Top row occupied');
        this.shell.surface.classList.add('petrifying');
        const title = document.querySelector<HTMLElement>('#loss-title');
        title?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'forwards' });
        const wave = { value: -1 };
        const remaining = new Set(this.bars.values());
        const petrify = () => {
          for (const sprite of remaining) {
            if (sprite.y / CELL <= wave.value) {
              const length = Math.round(sprite.displayWidth / CELL);
              sprite.setTexture(`stone-${length}`).setDisplaySize(length * CELL, CELL);
              remaining.delete(sprite);
            }
          }
        };
        this.scene.events.on('update', petrify);
        try {
          await this.tween(wave, { value: 10 }, t.over, 'Linear');
          petrify();
        } finally {
          this.scene.events.off('update', petrify);
          this.shell.surface.classList.remove('petrifying');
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
  /** The physical layer of a targeted special, matching its transcript geometry. */
  private specialBurst(
    area: EffectArea,
    origin: LightPoint,
    targets: readonly LightPoint[],
    t: Timing,
    reduced: boolean,
  ): void {
    const d = t.slide * 3 * SPECIAL_LIGHT_SCALE;
    const fallback = 'fallback' in area && area.fallback !== null ? targets[0] : undefined;
    switch (area.shape) {
      case 'beam':
        if (fallback)
          this.bursts.drill([{ from: origin, to: fallback }], SPECIAL_ART.beam.color, d, reduced);
        else
          this.bursts.beam(
            area.columns,
            origin.y,
            area.rows.length ? (Math.min(...area.rows) + 0.5) * CELL : origin.y - CELL,
            SPECIAL_ART.beam.color,
            d,
            reduced,
          );
        break;
      case 'box':
        this.bursts.nova(
          { x: (area.xFrom + area.xTo + 1) * 40, y: (area.yFrom + area.yTo + 1) * 40 },
          (area.xTo - area.xFrom + 1) * CELL,
          (area.yTo - area.yFrom + 1) * CELL,
          SPECIAL_ART.nova.color,
          d,
          reduced,
          t.shake,
        );
        break;
      case 'row':
        if (area.row !== null)
          this.bursts.comet((area.row + 0.5) * CELL, SPECIAL_ART.comet.color, d, reduced);
        break;
      case 'drill':
        this.bursts.drill(
          fallback
            ? [{ from: origin, to: fallback }]
            : area.hits.flatMap((hit) =>
                hit.row === null
                  ? []
                  : [
                      {
                        from: { x: (hit.column + 0.5) * CELL, y: origin.y },
                        to: { x: (hit.column + 0.5) * CELL, y: (hit.row + 0.5) * CELL },
                      },
                    ],
              ),
          SPECIAL_ART.drill.color,
          d,
          reduced,
        );
        break;
      case 'style':
        this.bursts.prism(origin, targets, d, reduced);
        break;
    }
  }
  private point(id: number): LightPoint {
    const bar = this.bars.get(id);
    return bar
      ? { x: bar.x + bar.displayWidth / 2, y: bar.y + CELL / 2 }
      : (this.departed.get(id) ?? { x: 320, y: 400 });
  }
  private remember(id: number): void {
    this.departed.set(id, this.point(id));
  }
  private async light(
    t: Timing,
    draw: (g: Phaser.GameObjects.Graphics, p: number) => void,
    scale = 1,
  ): Promise<void> {
    const g = this.scene.add.graphics().setBlendMode('SCREEN').setDepth(12);
    this.temporary.add(g);
    const clock = { p: 0 };
    const update = () => draw(g, clock.p);
    this.scene.events.on('update', update);
    update();
    try {
      await this.tween(
        clock,
        { p: 1 },
        (t === TIMING.reduced ? 100 : t.slide * 3) * scale,
        'Linear',
      );
      update();
    } finally {
      this.scene.events.off('update', update);
      g.destroy();
      this.temporary.delete(g);
    }
  }
  private async pop(
    text: string,
    origin: LightPoint,
    color: number,
    t: Timing,
    signature: string,
  ): Promise<void> {
    const gentle = t === TIMING.reduced;
    const label = this.scene.add
      .text(Math.max(100, Math.min(540, origin.x)), Math.max(35, origin.y - 12), text, {
        fontFamily: 'Manrope, sans-serif',
        fontSize: signature === 'resonance' ? '26px' : '21px',
        fontStyle: 'bold',
        color: `#${color.toString(16).padStart(6, '0')}`,
        stroke: '#100c27',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(14)
      .setAlpha(0);
    this.temporary.add(label);
    try {
      await this.tween(label, { alpha: 1 }, t.slide * 0.4);
      const displacement = gentle
        ? 0
        : signature === 'bounty'
          ? -32
          : signature === 'CAP_REACHED'
            ? 4
            : signature === 'DEPTH_LIMIT'
              ? 12
              : signature === 'GUARDIAN' || signature === 'REVIVE'
                ? -8
                : -18;
      await this.tween(
        label,
        { alpha: 0, y: label.y + displacement },
        gentle ? 100 : t.slide * 2.6,
        'Quad.easeOut',
      );
    } finally {
      label.destroy();
      this.temporary.delete(label);
    }
  }
  private async shatter(ids: readonly number[], t: Timing, reduced: boolean): Promise<void> {
    const sprites: Phaser.GameObjects.Image[] = [];
    for (const id of ids) {
      const bar = this.bars.get(id);
      if (!bar) continue;
      this.remember(id);
      sprites.push(bar);
      const tint = parseInt(
        COLORS[Number(bar.texture.key.split('-')[1]) % 5]?.slice(1) ?? 'ffffff',
        16,
      );
      for (let cell = 0; cell < Math.round(bar.displayWidth / CELL); cell++)
        this.fx.burst(bar.x + (cell + 0.5) * CELL, bar.y + 40, tint, 1, t, reduced);
    }
    await this.tween(sprites, { alpha: 0 }, t === TIMING.reduced ? t.clear : t.clear + 30);
    for (const id of ids) {
      this.bars.get(id)?.destroy();
      this.bars.delete(id);
    }
  }
}
