/**
 * Horizontal slides of rigid bars (02 R02, R03). Pure: inputs are never mutated.
 *
 * A slide moves one bar along its own row to `targetX`. It is legal when the target is
 * in bounds (0 ≤ targetX ≤ W − length), differs from the current x, and the whole swept
 * path is free of other bars. No gravity, clearing or turn logic lives here (Gate 2).
 */
import { BOARD_WIDTH, type Bar, type BarId, type Rejection } from '@prismline/game-contracts';

/** A slide that the board itself rules out (the command-level checks live in movement.ts). */
export type SlideRejection = Rejection & {
  readonly reason: 'UNKNOWN_BLOCK' | 'NO_OP' | 'OUT_OF_BOUNDS' | 'PATH_BLOCKED';
};

/** Thrown by applySlide for an illegal slide: a programming error, never a game outcome. */
export class SlideError extends Error {
  override readonly name = 'SlideError';
}

/** Board-level legality of moving bar `blockId` to `targetX`, in contract precedence order. */
export function slideRejection(
  bars: readonly Bar[],
  blockId: BarId,
  targetX: number,
): SlideRejection | null {
  const bar = bars.find((b) => b.id === blockId);
  if (bar === undefined) {
    return { reason: 'UNKNOWN_BLOCK', message: `No bar with id ${blockId} is on the board.` };
  }
  if (targetX === bar.x) {
    return { reason: 'NO_OP', message: `Bar ${blockId} is already at x=${targetX}.` };
  }
  const maxX = BOARD_WIDTH - bar.length;
  if (targetX < 0 || targetX > maxX) {
    return {
      reason: 'OUT_OF_BOUNDS',
      message: `Bar ${blockId} (length ${bar.length}) can only move to x=0..${maxX}, not x=${targetX}.`,
    };
  }
  // The swept span covers every cell the bar touches on its way (02 R02 "entire swept path").
  const from = Math.min(bar.x, targetX);
  const to = Math.max(bar.x, targetX) + bar.length - 1;
  const blocker = bars.find(
    (o) => o.id !== bar.id && o.y === bar.y && o.x <= to && o.x + o.length - 1 >= from,
  );
  if (blocker !== undefined) {
    return {
      reason: 'PATH_BLOCKED',
      message: `Bar ${blocker.id} blocks bar ${blockId}'s path to x=${targetX}.`,
    };
  }
  return null;
}

/** Every legal target x for `bar`, ascending: the contiguous free run on each side of it. */
export function legalTargets(bars: readonly Bar[], bar: Bar): number[] {
  const occupied = new Array<boolean>(BOARD_WIDTH).fill(false);
  for (const o of bars) {
    if (o.y === bar.y && o.id !== bar.id) occupied.fill(true, o.x, o.x + o.length);
  }
  const left: number[] = [];
  for (let x = bar.x - 1; x >= 0 && !occupied[x]; x--) left.push(x);
  const right: number[] = [];
  for (let x = bar.x + 1; x + bar.length <= BOARD_WIDTH && !occupied[x + bar.length - 1]; x++) {
    right.push(x);
  }
  return [...left.reverse(), ...right];
}

/**
 * The internal Gate 1 board step (ADR-0010): returns new bars with bar `blockId` at
 * `targetX` and every other bar unchanged (same objects), plus the bar's previous x.
 * Throws SlideError for an illegal slide.
 */
export function slideBar(
  bars: readonly Bar[],
  blockId: BarId,
  targetX: number,
): { readonly bars: readonly Bar[]; readonly fromX: number } {
  const rejection = slideRejection(bars, blockId, targetX);
  if (rejection !== null) throw new SlideError(rejection.message);
  // a null rejection means the bar exists (UNKNOWN_BLOCK is checked first)
  const moving = bars.find((b) => b.id === blockId) as Bar;
  return {
    bars: bars.map((b) => (b === moving ? { ...b, x: targetX } : b)),
    fromX: moving.x,
  };
}

/** slideBar without the previous x. */
export function applySlide(bars: readonly Bar[], blockId: BarId, targetX: number): readonly Bar[] {
  return slideBar(bars, blockId, targetX).bars;
}
