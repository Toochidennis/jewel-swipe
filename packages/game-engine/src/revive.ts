/**
 * The rewarded second chance (CR-005 §2.2). Pure and deterministic: the input state is never
 * mutated, and a rejected command returns the identical state with no events.
 *
 * Every bar on rows 0..REVIVE_ROWS-1 is removed; specials on them fizzle with REVIVE and never
 * activate. The remaining bars need no gravity: they were settled and only bars above them
 * went. The next preview is locked from the stored PRNG exactly as a surviving turn does.
 */
import {
  REVIVE_ROWS,
  rejectionStatus,
  UNLOCK_ROWS_CAP,
  type GameState,
  type MoveResult,
  type ReviveCommand,
} from '@prismline/game-contracts';
import { enumerateLegalMoves, validateRevive } from './movement';
import type { PreviewSource } from './preview';
import { Transcript } from './transcript';
import { nextPreview } from './turn';

export function revive(
  state: GameState,
  command: ReviveCommand,
  source: PreviewSource,
): MoveResult {
  const rejection = validateRevive(state, command);
  if (rejection !== null) {
    return {
      status: rejectionStatus(rejection.reason),
      state,
      events: [],
      rejection,
    } as MoveResult;
  }
  const t = new Transcript(state.turnNumber + 1, state.score, true, state.guardianCharges);
  t.emit('TurnStarted', { turnNumber: t.turn });
  const ordered = [...state.bars].sort((a, b) => a.id - b.id);
  const removed = ordered.filter((b) => b.y < REVIVE_ROWS);
  t.emit('RunRevived', {
    rows: Array.from({ length: REVIVE_ROWS }, (_, row) => row),
    removedBarIds: removed.map((b) => b.id),
  });
  for (const b of removed) {
    if (b.special !== undefined) {
      t.emit('SpecialFizzled', {
        blockId: b.id,
        kind: b.special,
        reason: 'REVIVE',
        depth: null,
        waveIndex: null,
      });
    }
  }
  const bars = state.bars.filter((b) => b.y >= REVIVE_ROWS);
  const next = nextPreview(source, state.nextPreviewId, t.turn, bars, state.prngState, {
    level: state.level,
    unlockRows: Math.min(UNLOCK_ROWS_CAP, state.unlockBaseRows + state.rowsClearedTotal),
    guardianCharges: state.guardianCharges,
  });
  t.emit('PreviewLocked', { previewId: next.row.previewId, rowDefinition: next.row });
  const ready: GameState = {
    ...state,
    phase: 'READY',
    gameOverReason: null,
    turnNumber: t.turn,
    bars,
    nextRow: next.row,
    prngState: next.prngState,
    nextPreviewId: state.nextPreviewId + 1,
    revived: true,
  };
  if (enumerateLegalMoves(ready).length === 0) t.emit('DeadlockDetected', {});
  return { status: 'accepted', state: ready, events: t.events, rejection: null };
}
