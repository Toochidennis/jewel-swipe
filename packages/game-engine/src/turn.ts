/**
 * The committed turn (02 R09; Gate 2, ADR-0010). Pure and deterministic: the input state is
 * never mutated, and a rejected command returns the identical state with no events.
 *
 * Order (02 R09): validate → TurnStarted → slide (or Advance Row) → gravity and clear
 * waves to a fixed point (slide only) → shift up → insert the locked preview → gravity and
 * clear waves to a fixed point → loss check (top row) → otherwise lock the next preview and
 * report deadlock. Gate 2 records factual events only; scoring and level are Gate 3
 * (ADR-0013), so `score`, `rowsClearedTotal` and `level` are left unchanged.
 */
import {
  BOARD_HEIGHT,
  rejectionStatus,
  validateRowDefinition,
  type AdvanceRowCommand,
  type Bar,
  type GameEngineApi,
  type GameState,
  type MoveResult,
  type PrngState,
  type Rejection,
  type RowDefinition,
  type SubmitMoveCommand,
} from '@prismline/game-contracts';
import { enumerateLegalMoves, validateAdvanceRow, validateSubmitMove } from './movement';
import { settle } from './physics';
import { PreviewSourceError, type PreviewSource } from './preview';
import { slideBar } from './slide';
import { Transcript } from './transcript';

const LAST_Y = BOARD_HEIGHT - 1;

/** The input state breaks the engine precondition (it doesn't satisfy validateGameState). */
export class EngineStateError extends Error {
  override readonly name = 'EngineStateError';
}

type Action =
  | { readonly kind: 'slide'; readonly blockId: number; readonly targetX: number }
  | { readonly kind: 'advance' };

function rejected(state: GameState, rejection: Rejection): MoveResult {
  return {
    status: rejectionStatus(rejection.reason),
    state,
    events: [],
    rejection,
  } as MoveResult;
}

const isPrngState = (p: unknown): p is PrngState => {
  if (typeof p !== 'object' || p === null) return false;
  const { algorithm, words } = p as { algorithm?: unknown; words?: unknown };
  return (
    algorithm === 'sfc32' &&
    Array.isArray(words) &&
    words.length === 4 &&
    [0, 1, 2, 3].every(
      (i) =>
        Object.hasOwn(words, i) &&
        Number.isInteger(words[i]) &&
        words[i] >= 0 &&
        words[i] <= 0xffffffff,
    )
  );
};

/** Asks the source for the next preview and checks it (02 R06 grammar, PRNG state shape). */
function nextPreview(
  source: PreviewSource,
  previewId: number,
  turnNumber: number,
  bars: readonly Bar[],
  prngState: PrngState,
): { readonly row: RowDefinition; readonly prngState: PrngState } {
  const response = source({ previewId, turnNumber, bars, prngState });
  const row: RowDefinition = {
    previewId,
    bars: response.bars.map(({ x, length, styleId }) => ({ x, length, styleId })),
  };
  const checked = validateRowDefinition(row, 'preview');
  if (!checked.ok) throw new PreviewSourceError(checked.issues.join('; '));
  if (!isPrngState(response.prngState)) {
    throw new PreviewSourceError('preview source returned an invalid PRNG state');
  }
  return {
    row,
    prngState: { algorithm: 'sfc32', words: [...response.prngState.words] } as PrngState,
  };
}

/** Resolves one accepted action into the next state and its ordered events. */
function resolveTurn(state: GameState, action: Action, source: PreviewSource): MoveResult {
  const preview = state.nextRow;
  if (preview === null) throw new EngineStateError('a READY state must have a locked preview');
  const t = new Transcript(state.turnNumber + 1);
  t.emit('TurnStarted', { turnNumber: t.turn });

  let bars = state.bars;
  if (action.kind === 'slide') {
    const slid = slideBar(bars, action.blockId, action.targetX);
    t.emit('MoveCommitted', { blockId: action.blockId, fromX: slid.fromX, toX: action.targetX });
    bars = settle(slid.bars, t);
  } else {
    t.emit('RowAdvanced', { previewId: preview.previewId });
  }

  // Shift every remaining bar up one row (02 R06). A READY board has an empty top row and
  // gravity only moves bars down, so no bar can be on y=0 here for a valid state.
  if (bars.some((b) => b.y === 0)) {
    throw new EngineStateError('a bar is on the top row before the shift; the state was not READY');
  }
  t.emit('BoardShiftedUp', {
    barIds: bars.map((b) => b.id),
    fromRows: bars.map((b) => b.y),
    toRows: bars.map((b) => b.y - 1),
  });
  bars = bars.map((b) => ({ ...b, y: b.y - 1 }));

  // Insert exactly the locked preview at y=9, with new ids ascending by x (CONTRACT_V0 §1).
  const inserted: Bar[] = preview.bars.map((s, i) => ({
    id: state.nextBarId + i,
    x: s.x,
    y: LAST_Y,
    length: s.length,
    styleId: s.styleId,
  }));
  t.emit('RowInserted', { previewId: preview.previewId, bars: inserted });
  bars = settle([...bars, ...inserted], t);

  const common = {
    ...state,
    turnNumber: t.turn,
    bars,
    nextBarId: state.nextBarId + inserted.length,
  };
  // Loss only after all automatic resolution (02 R08).
  if (bars.some((b) => b.y === 0)) {
    t.emit('GameEnded', { reason: 'TOP_ROW_OCCUPIED' });
    const over: GameState = {
      ...common,
      phase: 'GAME_OVER',
      nextRow: null,
      gameOverReason: 'TOP_ROW_OCCUPIED',
    };
    return { status: 'accepted', state: over, events: t.events, rejection: null };
  }

  const next = nextPreview(source, state.nextPreviewId, t.turn, bars, state.prngState);
  t.emit('PreviewLocked', { previewId: next.row.previewId, rowDefinition: next.row });
  const ready: GameState = {
    ...common,
    nextRow: next.row,
    prngState: next.prngState,
    nextPreviewId: state.nextPreviewId + 1,
  };
  if (enumerateLegalMoves(ready).length === 0) t.emit('DeadlockDetected', {});
  else if (action.kind === 'advance') t.emit('DeadlockCleared', {});
  return { status: 'accepted', state: ready, events: t.events, rejection: null };
}

/** Commits one slide as a full turn, or returns the rejection with the identical state. */
export function submitMove(
  state: GameState,
  command: SubmitMoveCommand,
  source: PreviewSource,
): MoveResult {
  const rejection = validateSubmitMove(state, command);
  if (rejection !== null) return rejected(state, rejection);
  return resolveTurn(
    state,
    { kind: 'slide', blockId: command.blockId, targetX: command.targetX },
    source,
  );
}

/** Commits Advance Row (only on a true deadlock, 02 R08), or returns the rejection. */
export function advanceRow(
  state: GameState,
  command: AdvanceRowCommand,
  source: PreviewSource,
): MoveResult {
  const rejection = validateAdvanceRow(state, command);
  if (rejection !== null) return rejected(state, rejection);
  return resolveTurn(state, { kind: 'advance' }, source);
}

export type Gate2Engine = Pick<
  GameEngineApi,
  'enumerateLegalMoves' | 'validateSubmitMove' | 'validateAdvanceRow' | 'submitMove' | 'advanceRow'
>;

/** The engine API (contract shape) bound to a preview source: a fixture now, the seeded generator at Gate 3. */
export function createEngine(source: PreviewSource): Gate2Engine {
  return {
    enumerateLegalMoves,
    validateSubmitMove,
    validateAdvanceRow,
    submitMove: (state, command) => submitMove(state, command, source),
    advanceRow: (state, command) => advanceRow(state, command, source),
  };
}
