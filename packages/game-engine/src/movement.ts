/**
 * Gate 1 engine API (ADR-0010): legal-move enumeration and command validation.
 * Pure and deterministic. No input is mutated, and nothing here advances a turn.
 * Precondition (CONTRACT_V0 §4): `state` satisfies validateGameState.
 */
import {
  BALANCE_VERSION,
  RULES_VERSION,
  SCHEMA_VERSION,
  validateCommand,
  type AdvanceRowCommand,
  type ReviveCommand,
  type BarId,
  type GameEngineApi,
  type GameState,
  type LegalMove,
  type Rejection,
  type RejectionReason,
  type SubmitMoveCommand,
} from '@prismline/game-contracts';
import { legalTargets, slideRejection } from './slide';

const reject = (reason: RejectionReason, message: string): Rejection => ({ reason, message });

/**
 * Checks shared by every turn command, in contract precedence order (CONTRACT_V0 §4):
 * MALFORMED_COMMAND, UNSUPPORTED_VERSION, WRONG_RUN, STALE_TURN, then GAME_OVER — except for
 * Revive, which runs only in GAME_OVER (CR-005 §2.1). Returns the parsed command when all pass.
 */
function checkTurnCommand<T extends 'SubmitMove' | 'AdvanceRow' | 'Revive'>(
  state: GameState,
  command: unknown,
  type: T,
): Rejection | Extract<SubmitMoveCommand | AdvanceRowCommand | ReviveCommand, { type: T }> {
  const parsed = validateCommand(command);
  if (!parsed.ok) return reject('MALFORMED_COMMAND', parsed.issues.join('; '));
  const value = parsed.value;
  if (value.type !== type) {
    return reject('MALFORMED_COMMAND', `Expected a ${type} command, got ${value.type}.`);
  }
  if (
    state.schemaVersion !== SCHEMA_VERSION ||
    state.rulesVersion !== RULES_VERSION ||
    state.balanceVersion !== BALANCE_VERSION
  ) {
    return reject(
      'UNSUPPORTED_VERSION',
      `This engine supports schema ${SCHEMA_VERSION}, rules ${RULES_VERSION}, balance ${BALANCE_VERSION}.`,
    );
  }
  const turnCommand = value as Extract<
    SubmitMoveCommand | AdvanceRowCommand | ReviveCommand,
    { type: T }
  >;
  if (turnCommand.runId !== state.runId) {
    return reject('WRONG_RUN', `Command is for run ${turnCommand.runId}, not ${state.runId}.`);
  }
  if (turnCommand.expectedTurn !== state.turnNumber) {
    return reject(
      'STALE_TURN',
      `Command expects turn ${turnCommand.expectedTurn}; the state is at turn ${state.turnNumber}.`,
    );
  }
  if (type === 'Revive') {
    if (state.phase !== 'GAME_OVER') {
      return reject('NOT_GAME_OVER', 'A second chance is only available when the run is over.');
    }
    if (state.revived === true) {
      return reject('ALREADY_REVIVED', 'This run has already used its second chance.');
    }
  } else if (state.phase === 'GAME_OVER') return reject('GAME_OVER', 'The run is over.');
  return turnCommand;
}

const isRejection = (value: Rejection | object): value is Rejection => 'reason' in value;

/** Every legal slide (02 R02), sorted by blockId then targetX. [] in GAME_OVER or for an unknown id. */
export function enumerateLegalMoves(state: GameState, blockId?: BarId): readonly LegalMove[] {
  if (state.phase !== 'READY') return [];
  const bars = [...state.bars].sort((a, b) => a.id - b.id);
  return bars
    .filter((bar) => blockId === undefined || bar.id === blockId)
    .flatMap((bar) =>
      legalTargets(state.bars, bar).map((targetX) => ({ blockId: bar.id, targetX })),
    );
}

/** The rejection submitMove would return, or null if the slide would be accepted. */
export function validateSubmitMove(state: GameState, command: SubmitMoveCommand): Rejection | null {
  const checked = checkTurnCommand(state, command, 'SubmitMove');
  if (isRejection(checked)) return checked;
  return slideRejection(state.bars, checked.blockId, checked.targetX);
}

/** The rejection advanceRow would return, or null if Advance Row is allowed (02 R08). */
export function validateAdvanceRow(state: GameState, command: AdvanceRowCommand): Rejection | null {
  const checked = checkTurnCommand(state, command, 'AdvanceRow');
  if (isRejection(checked)) return checked;
  if (enumerateLegalMoves(state).length > 0) {
    return reject('NOT_DEADLOCKED', 'Advance Row is only allowed when no bar can slide.');
  }
  return null;
}

/** The rejection revive would return, or null if the second chance is allowed (CR-005 §2.1). */
export function validateRevive(state: GameState, command: ReviveCommand): Rejection | null {
  const checked = checkTurnCommand(state, command, 'Revive');
  return isRejection(checked) ? checked : null;
}

/** Compile-time check that the Gate 1 functions match the contract's API shape. */
export const gate1Api: Pick<
  GameEngineApi,
  'enumerateLegalMoves' | 'validateSubmitMove' | 'validateAdvanceRow'
> = { enumerateLegalMoves, validateSubmitMove, validateAdvanceRow };
