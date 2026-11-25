/**
 * Preliminary Prismline engine/UI contract types (CONTRACTS_VERSION 0.3.0).
 * Semantics: docs/prismline/contracts/CONTRACT_V0.md. Canon: docs/prismline/spec-v2/02 and 04.
 */

/** Positive integer, unique within a run, allocated in ascending order from `GameState.nextBarId`. */
export type BarId = number;
/** Positive integer, allocated in ascending order from `GameState.nextPreviewId`. */
export type PreviewId = number;
/** Opaque run identifier supplied by the browser shell: 1-64 chars of `[A-Za-z0-9_-]`. */
export type RunId = string;
/** Unsigned 32-bit integer gameplay seed. */
export type Seed = number;
export type BarLength = 1 | 2 | 3 | 4;

/** A rigid one-row horizontal bar (02 R01). Occupies cells (x+i, y) for i < length. */
export interface Bar {
  readonly id: BarId;
  readonly x: number;
  readonly y: number;
  readonly length: BarLength;
  /** Appearance only; never affects gameplay (02 R01). */
  readonly styleId: number;
}

/** One bar of an incoming row, before insertion assigns it a BarId. */
export interface RowSegment {
  readonly x: number;
  readonly length: BarLength;
  readonly styleId: number;
}

/** An exact, immutable incoming row (02 R06, 03 C). Segments are sorted by x. */
export interface RowDefinition {
  readonly previewId: PreviewId;
  readonly bars: readonly RowSegment[];
}

export type GamePhase = 'READY' | 'GAME_OVER';
export type GameOverReason = 'TOP_ROW_OCCUPIED';

/** Serialized gameplay PRNG state (02 R10). Algorithm proposal: ADR-0008 / CONTRACT_V0.md. */
export interface PrngState {
  readonly algorithm: 'sfc32';
  readonly words: readonly [number, number, number, number];
}

/** The authoritative, fully resolved per-run state (02 R10, 04 E). */
export interface GameState {
  readonly schemaVersion: 1;
  readonly rulesVersion: string;
  readonly balanceVersion: string;
  readonly runId: RunId;
  readonly seed: Seed;
  readonly prngState: PrngState;
  readonly phase: GamePhase;
  /** Number of accepted turns so far; 0 after NewRun. */
  readonly turnNumber: number;
  /** Sorted by ascending id. */
  readonly bars: readonly Bar[];
  /** The locked preview in READY; null in GAME_OVER. */
  readonly nextRow: RowDefinition | null;
  readonly score: number;
  readonly rowsClearedTotal: number;
  /** Always 1 + floor(rowsClearedTotal / 10) (02 R07). */
  readonly level: number;
  readonly gameOverReason: GameOverReason | null;
  readonly nextBarId: BarId;
  readonly nextPreviewId: PreviewId;
}

// ---------------------------------------------------------------- commands

export interface NewRunCommand {
  readonly type: 'NewRun';
  readonly runId: RunId;
  readonly seed: Seed;
  readonly rulesVersion: string;
  readonly balanceVersion: string;
}

export interface SubmitMoveCommand {
  readonly type: 'SubmitMove';
  readonly runId: RunId;
  /** Must equal `GameState.turnNumber` of the state the command is applied to. */
  readonly expectedTurn: number;
  readonly blockId: BarId;
  readonly targetX: number;
}

/** Only accepted when the READY board has zero legal slides (02 R08). */
export interface AdvanceRowCommand {
  readonly type: 'AdvanceRow';
  readonly runId: RunId;
  readonly expectedTurn: number;
}

export type GameCommand = NewRunCommand | SubmitMoveCommand | AdvanceRowCommand;

export interface LegalMove {
  readonly blockId: BarId;
  readonly targetX: number;
}

// ---------------------------------------------------------------- results

export type CommandStatus = 'accepted' | 'invalid' | 'no_op' | 'version_mismatch';

/** Rejection reasons; when several apply, the first in REJECTION_PRECEDENCE is reported. */
export type RejectionReason =
  | 'MALFORMED_COMMAND'
  | 'UNSUPPORTED_VERSION'
  | 'WRONG_RUN'
  | 'STALE_TURN'
  | 'GAME_OVER'
  | 'UNKNOWN_BLOCK'
  | 'NO_OP'
  | 'OUT_OF_BOUNDS'
  | 'PATH_BLOCKED'
  | 'NOT_DEADLOCKED';

export interface Rejection {
  readonly reason: RejectionReason;
  readonly message: string;
}

/**
 * Result of SubmitMove / AdvanceRow (04 D). Accepted: a new resolved state, the turn's
 * events and `rejection: null`. Rejected: `state` is the identical input object, `events`
 * is empty and no PRNG is consumed (02 R09 step 2, R10).
 */
export type MoveResult =
  | {
      readonly status: 'accepted';
      readonly state: GameState;
      readonly events: readonly GameEvent[];
      readonly rejection: null;
    }
  | {
      readonly status: Exclude<CommandStatus, 'accepted'>;
      readonly state: GameState;
      readonly events: readonly [];
      readonly rejection: Rejection;
    };

export type NewRunResult =
  | {
      readonly status: 'accepted';
      readonly state: GameState;
      readonly events: readonly GameEvent[];
      readonly rejection: null;
    }
  | {
      readonly status: 'invalid' | 'version_mismatch';
      readonly state: null;
      readonly events: readonly [];
      readonly rejection: Rejection;
    };

export type RestoreResult =
  | { readonly status: 'ok'; readonly state: GameState }
  | {
      readonly status: 'incompatible';
      readonly reason: 'UNSUPPORTED_SCHEMA' | 'UNSUPPORTED_VERSION' | 'INVALID_SNAPSHOT';
      readonly issues: readonly string[];
    };

/**
 * The engine's public API shape, implemented in @prismline/game-engine.
 * Gating (ADR-0010, approved): Gate 1 enumerateLegalMoves,
 * validateSubmitMove, validateAdvanceRow (pure, non-mutating); Gate 2 submitMove, advanceRow
 * (full turn transaction); Gate 3 newRun, restoreRun, getStateSnapshot.
 * Precondition (all methods except restoreRun): `state` satisfies validateGameState.
 * Behavior for an invalid state is unspecified; restoreRun is the validating entry point.
 */
export interface GameEngineApi {
  /**
   * Every legal slide (02 R02), sorted by blockId then targetX. Empty in GAME_OVER, and
   * empty when `blockId` is given but no bar has that id.
   */
  enumerateLegalMoves(state: GameState, blockId?: BarId): readonly LegalMove[];
  /**
   * The rejection `submitMove` would return, or null if the move would be accepted.
   * A command that fails `validateCommand` (including a wrong `type`) is MALFORMED_COMMAND.
   */
  validateSubmitMove(state: GameState, command: SubmitMoveCommand): Rejection | null;
  /** The rejection `advanceRow` would return, or null if Advance Row would be accepted. */
  validateAdvanceRow(state: GameState, command: AdvanceRowCommand): Rejection | null;
  submitMove(state: GameState, command: SubmitMoveCommand): MoveResult;
  advanceRow(state: GameState, command: AdvanceRowCommand): MoveResult;
  newRun(command: NewRunCommand): NewRunResult;
  restoreRun(snapshot: unknown): RestoreResult;
  getStateSnapshot(state: GameState): GameState;
}

// ---------------------------------------------------------------- events

export interface FallMove {
  readonly blockId: BarId;
  readonly fromY: number;
  readonly toY: number;
}

export interface EventPayloads {
  TurnStarted: { readonly turnNumber: number };
  MoveCommitted: { readonly blockId: BarId; readonly fromX: number; readonly toX: number };
  RowAdvanced: { readonly previewId: PreviewId };
  BarsFell: { readonly tickNumber: number; readonly moves: readonly FallMove[] };
  RowsCleared: {
    readonly waveIndex: number;
    readonly rowIndices: readonly number[];
    readonly removedBarIds: readonly BarId[];
    /** CR-003 points for this wave (growth of 8 × rows × waves); always followed by its ScoreChanged. */
    readonly pointsAwarded: number;
  };
  ScoreChanged: { readonly from: number; readonly to: number; readonly delta: number };
  LevelChanged: { readonly fromLevel: number; readonly toLevel: number };
  BoardShiftedUp: {
    readonly barIds: readonly BarId[];
    readonly fromRows: readonly number[];
    readonly toRows: readonly number[];
  };
  RowInserted: { readonly previewId: PreviewId; readonly bars: readonly Bar[] };
  PreviewLocked: { readonly previewId: PreviewId; readonly rowDefinition: RowDefinition };
  DeadlockDetected: Record<string, never>;
  DeadlockCleared: Record<string, never>;
  GameEnded: { readonly reason: GameOverReason };
}

export type GameEventType = keyof EventPayloads;

/**
 * Event envelope. `(turn, sequence)` is the event's unique id within a run: `turn` is the
 * accepted turn the event belongs to (0 for NewRun) and `sequence` its 0-based position
 * in that turn's transcript.
 */
export type GameEvent = {
  [K in GameEventType]: {
    readonly type: K;
    readonly turn: number;
    readonly sequence: number;
    readonly payload: EventPayloads[K];
  };
}[GameEventType];

// ---------------------------------------------------------------- fixtures

export type FixtureKind = 'state' | 'command' | 'transcript' | 'replay';

/** One replayed command and what the engine must return for it. */
export interface ReplayStep {
  readonly command: GameCommand;
  readonly status: CommandStatus;
  /** The accepted command's events (NewRun: turn 0); [] for a rejected command. */
  readonly events: readonly GameEvent[];
  /** `stateChecksum` of the state after this step (the unchanged state after a rejection). */
  readonly stateChecksum: string;
}

/**
 * A golden replay (02 R10, 11 RNG-03). From `initialState` (or from the NewRun that is the
 * first step, with `initialState: null`), applying `steps` in order must reproduce every
 * status, event list, checksum and `finalState` byte for byte (canonical JSON).
 * Previews come from the seeded generator (`previewSource: 'seeded'`, `previews: []`) or
 * from `previews` (`'fixture'`: previews[i] gets preview id `initialState.nextPreviewId + i`).
 */
export interface ReplayData {
  readonly previewSource: 'fixture' | 'seeded';
  readonly initialState: GameState | null;
  readonly previews: readonly (readonly RowSegment[])[];
  readonly steps: readonly ReplayStep[];
  readonly finalState: GameState;
}

export interface ContractFixture {
  readonly fixtureId: string;
  readonly contractsVersion: string;
  readonly kind: FixtureKind;
  /** true: expected values come from the spec; false: schema sample only. */
  readonly normative: boolean;
  readonly specRefs: readonly string[];
  readonly description: string;
  readonly notes: string;
  readonly data: GameState | GameCommand | { readonly events: readonly GameEvent[] } | ReplayData;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly string[] };
