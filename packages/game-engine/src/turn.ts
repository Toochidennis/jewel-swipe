/**
 * The committed turn (02 R09; Gate 2, ADR-0010). Pure and deterministic: the input state is
 * never mutated, and a rejected command returns the identical state with no events.
 *
 * Order (02 R09): validate → TurnStarted → slide (or Advance Row) → gravity and clear
 * waves to a fixed point (slide only) → shift up → insert the locked preview → gravity and
 * clear waves to a fixed point → loss check (top row) → otherwise lock the next preview and
 * report deadlock. Every wave scores per 02 R07 (ScoreChanged after each RowsCleared);
 * LevelChanged follows the last wave when the level rises (03 B).
 */
import {
  BOARD_HEIGHT,
  MAX_BOUNTY_AGE,
  MAX_SPECIALS,
  rejectionStatus,
  UNLOCK_ROWS_CAP,
  validateRowDefinition,
  type AdvanceRowCommand,
  type Bar,
  type GameState,
  type MoveResult,
  type PrngState,
  type Rejection,
  type RowDefinition,
  type SubmitMoveCommand,
} from '@prismline/game-contracts';
import { EngineStateError } from './errors';
import { enumerateLegalMoves, validateAdvanceRow, validateSubmitMove } from './movement';
import { settle } from './physics';
import { PreviewSourceError, type PreviewSource } from './preview';
import { slideBar } from './slide';
import { Transcript } from './transcript';

const LAST_Y = BOARD_HEIGHT - 1;

export { EngineStateError };

export type Action =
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

/** Run context the preview source receives (CR-004 §7.2, ADR-0020). */
export interface PreviewContext {
  readonly level: number;
  readonly unlockRows: number;
  readonly guardianCharges: 0 | 1;
}

/**
 * Asks the source for the next preview and checks it: 02 R06 grammar, PRNG state shape,
 * and the special limits against the resolved board (CR-004 S-3, S-4, S-5).
 */
export function nextPreview(
  source: PreviewSource,
  previewId: number,
  turnNumber: number,
  bars: readonly Bar[],
  prngState: PrngState,
  context: PreviewContext,
): { readonly row: RowDefinition; readonly prngState: PrngState } {
  const response = source({ previewId, turnNumber, bars, prngState, ...context });
  const row: RowDefinition = {
    previewId,
    bars: response.bars.map(({ x, length, styleId, special }) => ({
      x,
      length,
      styleId,
      ...(special === undefined ? {} : { special }),
    })),
  };
  const checked = validateRowDefinition(row, 'preview');
  if (!checked.ok) throw new PreviewSourceError(checked.issues.join('; '));
  const kinds = [...bars, ...row.bars].flatMap((b) => (b.special === undefined ? [] : [b.special]));
  const guardians = kinds.filter((k) => k === 'guardian').length;
  if (
    kinds.length > MAX_SPECIALS ||
    guardians > 1 ||
    (context.guardianCharges === 1 && guardians > 0)
  ) {
    throw new PreviewSourceError('preview would break the special limits (CR-004 S-4, S-5)');
  }
  if (!isPrngState(response.prngState)) {
    throw new PreviewSourceError('preview source returned an invalid PRNG state');
  }
  return {
    row,
    prngState: { algorithm: 'sfc32', words: [...response.prngState.words] } as PrngState,
  };
}

/**
 * The physics of one turn (02 R09 steps 4-6): slide and settle (slide only), shift up,
 * insert `previewBars` at y=9 with ids from `firstId`, settle again. Emits into `t`.
 * Shared by committed turns and the generator's simulations, so both use one rule set.
 */
export function playTurn(
  bars: readonly Bar[],
  action: Action,
  preview: RowDefinition,
  firstId: number,
  t: Transcript,
): { readonly bars: readonly Bar[]; readonly inserted: readonly Bar[] } {
  let current = bars;
  if (action.kind === 'slide') {
    const slid = slideBar(current, action.blockId, action.targetX);
    t.emit('MoveCommitted', { blockId: action.blockId, fromX: slid.fromX, toX: action.targetX });
    current = settle(slid.bars, t);
  } else {
    t.emit('RowAdvanced', { previewId: preview.previewId });
  }

  // Shift every remaining bar up one row (02 R06). A READY board has an empty top row and
  // gravity only moves bars down, so no bar can be on y=0 here for a valid state.
  if (current.some((b) => b.y === 0)) {
    throw new EngineStateError('a bar is on the top row before the shift; the state was not READY');
  }
  if (t.recording) {
    t.emit('BoardShiftedUp', {
      barIds: current.map((b) => b.id),
      fromRows: current.map((b) => b.y),
      toRows: current.map((b) => b.y - 1),
    });
  }
  current = current.map((b) => ({ ...b, y: b.y - 1 }));

  // Insert exactly the locked preview at y=9, with new ids ascending by x (CONTRACT_V0 §1).
  const inserted: Bar[] = preview.bars.map((s, i) => ({
    id: firstId + i,
    x: s.x,
    y: LAST_Y,
    length: s.length,
    styleId: s.styleId,
    ...(s.special === undefined ? {} : { special: s.special }),
    ...(s.special === 'bounty' ? { bountyAge: 0 } : {}),
  }));
  t.emit('RowInserted', { previewId: preview.previewId, bars: inserted });
  return { bars: settle([...current, ...inserted], t), inserted };
}

/**
 * Bounty ageing (CR-004 §5.7, turn step 6): after the last settle, every Bounty that was on
 * the board before this turn (`id < nextBarId`) and is below the cap ages by one.
 */
function ageBounties(bars: readonly Bar[], nextBarId: number, t: Transcript): readonly Bar[] {
  const aged: { blockId: number; fromAge: number; toAge: number }[] = [];
  const result = bars.map((b) => {
    const age = b.bountyAge ?? MAX_BOUNTY_AGE;
    if (b.special !== 'bounty' || b.id >= nextBarId || age >= MAX_BOUNTY_AGE) return b;
    aged.push({ blockId: b.id, fromAge: age, toAge: age + 1 });
    return { ...b, bountyAge: age + 1 };
  });
  if (aged.length > 0) t.emit('BountiesAged', { bars: aged });
  return result;
}

/** Resolves one accepted action into the next state and its ordered events. */
function resolveTurn(state: GameState, action: Action, source: PreviewSource): MoveResult {
  const preview = state.nextRow;
  if (preview === null) throw new EngineStateError('a READY state must have a locked preview');
  const t = new Transcript(state.turnNumber + 1, state.score, true, state.guardianCharges);
  t.emit('TurnStarted', { turnNumber: t.turn });
  const played = playTurn(state.bars, action, preview, state.nextBarId, t);
  const inserted = played.inserted;
  const bars = ageBounties(played.bars, state.nextBarId, t);

  // Progression (02 R07, 03 B): level is display-only, from the run's cleared-row total.
  const rowsClearedTotal = state.rowsClearedTotal + t.rowsCleared;
  const level = 1 + Math.floor(rowsClearedTotal / 10);
  if (level !== state.level) t.emit('LevelChanged', { fromLevel: state.level, toLevel: level });

  // Guardian spend (CR-004 §6, step 8): a held charge removes the top row instead of losing.
  let charges: 0 | 1 = state.guardianCharges === 1 || t.guardianCharged ? 1 : 0;
  let resolved = bars;
  const top = bars.filter((b) => b.y === 0);
  if (charges === 1 && top.length > 0) {
    t.emit('GuardianSpent', { removedBarIds: top.map((b) => b.id) });
    for (const b of top) {
      if (b.special !== undefined) {
        t.emit('SpecialFizzled', {
          blockId: b.id,
          kind: b.special,
          reason: 'GUARDIAN',
          depth: null,
          waveIndex: null,
        });
      }
    }
    resolved = bars.filter((b) => b.y !== 0);
    charges = 0;
  }

  const common = {
    ...state,
    turnNumber: t.turn,
    bars: resolved,
    score: t.score,
    rowsClearedTotal,
    level,
    nextBarId: state.nextBarId + inserted.length,
    guardianCharges: charges,
  };
  // Loss only after all automatic resolution (02 R08).
  if (resolved.some((b) => b.y === 0)) {
    t.emit('GameEnded', { reason: 'TOP_ROW_OCCUPIED' });
    const over: GameState = {
      ...common,
      phase: 'GAME_OVER',
      nextRow: null,
      gameOverReason: 'TOP_ROW_OCCUPIED',
    };
    return { status: 'accepted', state: over, events: t.events, rejection: null };
  }

  const next = nextPreview(source, state.nextPreviewId, t.turn, resolved, state.prngState, {
    level,
    unlockRows: Math.min(UNLOCK_ROWS_CAP, state.unlockBaseRows + rowsClearedTotal),
    guardianCharges: charges,
  });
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
