/**
 * Rigid-bar gravity and row clearing (02 R04, R05). Pure: inputs are never mutated.
 *
 * Gravity runs in synchronous one-cell ticks. Each tick takes a snapshot of the occupied
 * cells, then moves every bar whose cells directly below are ALL empty in that snapshot
 * down by one row together (partial support holds a whole bar; a bar never moves into a
 * cell vacated in the same tick). Bars are never split: x, length and id never change.
 * Full rows are only checked at a stable state, and all of them clear as one wave.
 */
import { BOARD_HEIGHT, BOARD_WIDTH, type Bar } from '@prismline/game-contracts';
import { effectPhase } from './special';
import type { Transcript } from './transcript';

const LAST_Y = BOARD_HEIGHT - 1;

/** Thrown if gravity exceeds its proven bound: an engine bug, never a game outcome (02 R04). */
export class GravityLimitError extends Error {
  override readonly name = 'GravityLimitError';
}

type MutableBar = { -readonly [K in keyof Bar]: Bar[K] };

function mark(grid: Uint8Array, b: Bar, value: 0 | 1): void {
  const start = b.y * BOARD_WIDTH + b.x;
  for (let i = start; i < start + b.length; i++) grid[i] = value;
}

/**
 * Runs gravity ticks until no bar can descend, emitting one BarsFell per tick (moves in
 * the bars' order, ascending id). Each tick decides every falling bar from the occupancy
 * at the start of the tick, then moves them all together. Every tick lowers at least one
 * bar by one row, so there are at most LAST_Y × bars ticks; exceeding `maxTicks` (default:
 * that bound) throws GravityLimitError.
 */
export function fall(
  bars: readonly Bar[],
  t: Transcript,
  maxTicks = LAST_Y * bars.length,
): readonly Bar[] {
  const current: MutableBar[] = bars.map((b) => ({ ...b }));
  const grid = new Uint8Array(BOARD_WIDTH * BOARD_HEIGHT);
  for (const b of current) mark(grid, b, 1);
  for (let ticks = 0; ; ticks++) {
    const falling: MutableBar[] = [];
    for (const b of current) {
      if (b.y === LAST_Y) continue;
      const below = (b.y + 1) * BOARD_WIDTH + b.x;
      let free = true;
      for (let i = below; i < below + b.length; i++) if (grid[i] === 1) free = false;
      if (free) falling.push(b);
    }
    if (falling.length === 0) return current;
    if (ticks >= maxTicks) throw new GravityLimitError(`gravity exceeded ${maxTicks} ticks`);
    t.tick++;
    if (t.recording) {
      t.emit('BarsFell', {
        tickNumber: t.tick,
        moves: falling.map((b) => ({ blockId: b.id, fromY: b.y, toY: b.y + 1 })),
      });
    }
    for (const b of falling) mark(grid, b, 0);
    for (const b of falling) {
      b.y++;
      mark(grid, b, 1);
    }
  }
}

/** Rows (ascending) in which all eight cells are occupied (02 R05). */
export function fullRows(bars: readonly Bar[]): number[] {
  const rowCells = new Array<number>(BOARD_HEIGHT).fill(0);
  for (const b of bars) rowCells[b.y] = (rowCells[b.y] as number) + b.length;
  const rows: number[] = [];
  rowCells.forEach((n, y) => {
    if (n === BOARD_WIDTH) rows.push(y);
  });
  return rows;
}

/**
 * Gravity to rest, then clear all full rows as one wave, repeated until no full row remains
 * (02 R05; a later wave in the same action is a cascade). Bars are one row tall, so a
 * cleared bar is removed whole. Every wave removes at least eight cells, so this terminates.
 */
export function settle(bars: readonly Bar[], t: Transcript): readonly Bar[] {
  let current = fall(bars, t);
  for (let rows = fullRows(current); rows.length > 0; rows = fullRows(current)) {
    const cleared = current.filter((b) => rows.includes(b.y));
    t.clearWave(
      rows,
      cleared.map((b) => b.id),
      cleared.flatMap((b) => (b.special === undefined ? [] : [{ blockId: b.id, kind: b.special }])),
    );
    // CR-004 §3.1: the wave's Effect Phase runs on the post-wave snapshot, then gravity
    current = fall(
      effectPhase(
        current.filter((b) => !rows.includes(b.y)),
        cleared,
        t,
      ),
      t,
    );
  }
  return current;
}
