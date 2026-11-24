import type { CommandStatus, RejectionReason } from './types';

/** Contract version (ADR-0004): 0.x evolved through Gates 1–3; 1.0.0 is frozen at Gate 3 (ADR-0017). */
export const CONTRACTS_VERSION = '1.0.0';
export const SCHEMA_VERSION = 1;
/** Rules and balance versions of the imported Master Handoff Pack v2.0 (02 R10, R14). */
export const RULES_VERSION = '2.0';
export const BALANCE_VERSION = '2.0';

/** Board dimensions (02 R01). */
export const BOARD_WIDTH = 8;
export const BOARD_HEIGHT = 10;

/** First failing check wins (CONTRACT_V0.md §"Command validation"). */
export const REJECTION_PRECEDENCE: readonly RejectionReason[] = [
  'MALFORMED_COMMAND',
  'UNSUPPORTED_VERSION',
  'WRONG_RUN',
  'STALE_TURN',
  'GAME_OVER',
  'UNKNOWN_BLOCK',
  'NO_OP',
  'OUT_OF_BOUNDS',
  'PATH_BLOCKED',
  'NOT_DEADLOCKED',
];

/** The MoveResult status a rejection reason produces (04 D). */
export function rejectionStatus(reason: RejectionReason): Exclude<CommandStatus, 'accepted'> {
  if (reason === 'NO_OP') return 'no_op';
  if (reason === 'UNSUPPORTED_VERSION') return 'version_mismatch';
  return 'invalid';
}
