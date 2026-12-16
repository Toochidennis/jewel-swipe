import type { CommandStatus, RejectionReason, SpecialKind } from './types';

/** Contract version (ADR-0004): 1.0.0 frozen at Gate 3 (ADR-0017); 2.0.0 = CR-003 scoring; 3.0.0 = CR-004 specials. */
export const CONTRACTS_VERSION = '3.0.0';
export const SCHEMA_VERSION = 2;
/** Rules and balance versions: pack v2.0 plus CR-003 scoring and CR-004 specials (02 R10, R14). */
export const RULES_VERSION = '2.2';
export const BALANCE_VERSION = '2.2';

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
  'NOT_GAME_OVER',
  'ALREADY_REVIVED',
];

/** Rows a second chance clears, from the top (CR-005 §2.1). */
export const REVIVE_ROWS = 3;

/** The MoveResult status a rejection reason produces (04 D). */
export function rejectionStatus(reason: RejectionReason): Exclude<CommandStatus, 'accepted'> {
  if (reason === 'NO_OP') return 'no_op';
  if (reason === 'UNSUPPORTED_VERSION') return 'version_mismatch';
  return 'invalid';
}

// ---------------------------------------------------------------- special blocks (CR-004)

/** Canonical order: unlock order and weightedChoice iteration order. */
export const SPECIAL_KINDS: readonly SpecialKind[] = [
  'spark',
  'beam',
  'surge',
  'nova',
  'comet',
  'drill',
  'bounty',
  'prism',
  'magnet',
  'guardian',
];

/** Effective unlock rows at which each kind can spawn (ADR-0020). */
export const UNLOCK_ROWS: Readonly<Record<SpecialKind, number>> = {
  spark: 0,
  beam: 3,
  surge: 6,
  nova: 9,
  comet: 12,
  drill: 15,
  bounty: 18,
  prism: 21,
  magnet: 24,
  guardian: 27,
};
export const UNLOCK_ROWS_CAP = 27;
/** Specials on the board plus the locked preview (CR-004 S-4). */
export const MAX_SPECIALS = 3;
export const MAX_CHAIN_DEPTH = 2;
export const MAX_BOUNTY_AGE = 8;
export const MAX_SURGES_PER_WAVE = 2;
export const PRISM_CAP = 4;
export const PRISM_CAP_COMBO = 6;

const REMOVAL_KINDS: readonly SpecialKind[] = ['beam', 'nova', 'comet', 'drill', 'prism'];
const BOOKKEEPING_KINDS: readonly SpecialKind[] = ['spark', 'surge', 'bounty', 'guardian'];
/** How a kind resolves in the Effect Phase (CR-004 §3.3). */
export function specialClass(kind: SpecialKind): 'book' | 'removal' | 'magnet' {
  if (BOOKKEEPING_KINDS.includes(kind)) return 'book';
  return REMOVAL_KINDS.includes(kind) ? 'removal' : 'magnet';
}

/** Spark bonus for wave k (CR-004 §2.2). */
export const sparkBonus = (waveIndex: number): number => 16 * Math.min(waveIndex, 3);
/** Bounty bonus for its age (CR-004 §2.2). */
export const bountyBonus = (age: number): number => 8 * (2 + age);
/** Resonance bonus for n ≥ 2 effective activations in one wave (CR-004 §2.2). */
export const resonanceBonus = (activations: number): number => 16 * Math.min(activations - 1, 4);
