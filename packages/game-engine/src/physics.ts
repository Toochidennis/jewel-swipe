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
import type { Transcript } from './transcript';

const LAST_Y = BOARD_HEIGHT - 1;

/** Thrown if gravity exceeds its proven bound: an engine bug, never a game outcome (02 R04). */
export class GravityLimitError extends Error {
  override readonly name = 'GravityLimitError';
}

function occupancy(bars: readonly Bar[]): boolean[] {
  const cells = new Array<boolean>(BOARD_WIDTH * BOARD_HEIGHT).fill(false);
  for (const b of bars)
    cells.fill(true, b.y * BOARD_WIDTH + b.x, b.y * BOARD_WIDTH + b.x + b.length);
  return cells;
}

/** Bars that can drop one row now: not on the floor, with every cell directly below empty. */
function unsupported(bars: readonly Bar[]): Set<number> {
  const cells = occupancy(bars);
  const below = (b: Bar) =>
    cells.slice((b.y + 1) * BOARD_WIDTH + b.x, (b.y + 1) * BOARD_WIDTH + b.x + b.length);
  return new Set(bars.filter((b) => b.y < LAST_Y && !below(b).some(Boolean)).map((b) => b.id));
}

/**
 * Runs gravity ticks until no bar can descend, emitting one BarsFell per tick (moves in
 * ascending id order). Every tick lowers at least one bar by one row, so there are at most
 * LAST_Y × bars ticks; exceeding `maxTicks` (default: that bound) throws GravityLimitError.
 */
export function fall(
  bars: readonly Bar[],
  t: Transcript,
  maxTicks = LAST_Y * bars.length,
): readonly Bar[] {
  let current = bars;
  for (let ticks = 0; ; ticks++) {
    const falling = unsupported(current);
    if (falling.size === 0) return current;
    if (ticks >= maxTicks) throw new GravityLimitError(`gravity exceeded ${maxTicks} ticks`);
    t.tick++;
    t.emit('BarsFell', {
      tickNumber: t.tick,
      moves: current
        .filter((b) => falling.has(b.id))
        .map((b) => ({ blockId: b.id, fromY: b.y, toY: b.y + 1 })),
    });
    current = current.map((b) => (falling.has(b.id) ? { ...b, y: b.y + 1 } : b));
  }
}

/** Rows (ascending) in which all eight cells are occupied (02 R05). */
export function fullRows(bars: readonly Bar[]): number[] {
  const rowCells = (y: number) => bars.reduce((n, b) => (b.y === y ? n + b.length : n), 0);
  return Array.from({ length: BOARD_HEIGHT }, (_, y) => y).filter(
    (y) => rowCells(y) === BOARD_WIDTH,
  );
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
    t.wave++;
    t.emit('RowsCleared', {
      waveIndex: t.wave,
      rowIndices: rows,
      removedBarIds: cleared.map((b) => b.id),
    });
    current = fall(
      current.filter((b) => !rows.includes(b.y)),
      t,
    );
  }
  return current;
}
