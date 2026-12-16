/**
 * The complete engine API (04 D; Gate 3): run lifecycle (newRun, validated restoreRun,
 * getStateSnapshot) plus the Gate 1/2 move functions, bound to a preview source. The
 * production source is the seeded generator; tests and golden replays may pass a fixture.
 */
import {
  BALANCE_VERSION,
  canonicalJson,
  RULES_VERSION,
  SCHEMA_VERSION,
  UNLOCK_ROWS_CAP,
  validateCommand,
  validateGameState,
  type Bar,
  type GameEngineApi,
  type GameState,
  type NewRunCommand,
  type NewRunResult,
  type RestoreResult,
} from '@prismline/game-contracts';
import { seededPreviewSource } from './generator';
import {
  enumerateLegalMoves,
  validateAdvanceRow,
  validateRevive,
  validateSubmitMove,
} from './movement';
import type { PreviewSource } from './preview';
import { seedPrng } from './prng';
import { revive } from './revive';
import { Transcript } from './transcript';
import { advanceRow, nextPreview, submitMove } from './turn';

export type Engine = GameEngineApi;

/**
 * The fixed curated starting board (03 D.8; owner decision "one fixed board", ADR-0015).
 * Row 9: A x0, B x2, C x6 (2-bars); row 8: D on B, E on C; row 7: F (1-bar) on E.
 * Sliding B to x4 drops D into row 9, which clears: the first turn can teach gravity.
 * styleId = id mod 5 (ADR-0016).
 */
export const START_BOARD: readonly Bar[] = [
  { id: 1, x: 0, y: 9, length: 2, styleId: 1 },
  { id: 2, x: 2, y: 9, length: 2, styleId: 2 },
  { id: 3, x: 6, y: 9, length: 2, styleId: 3 },
  { id: 4, x: 2, y: 8, length: 2, styleId: 4 },
  { id: 5, x: 6, y: 8, length: 2, styleId: 0 },
  { id: 6, x: 6, y: 7, length: 1, styleId: 1 },
];

const detached = (state: GameState): GameState => JSON.parse(canonicalJson(state)) as GameState;

/** Starts a run: fixed board, seeded PRNG, preview 1 chosen by the source (04 D, 02 R10). */
export function newRun(command: NewRunCommand, source: PreviewSource): NewRunResult {
  const parsed = validateCommand(command);
  const reject = (
    status: 'invalid' | 'version_mismatch',
    reason: 'MALFORMED_COMMAND' | 'UNSUPPORTED_VERSION',
    message: string,
  ): NewRunResult => ({
    status,
    state: null,
    events: [],
    rejection: { reason, message },
  });
  if (!parsed.ok) return reject('invalid', 'MALFORMED_COMMAND', parsed.issues.join('; '));
  const cmd = parsed.value;
  if (cmd.type !== 'NewRun') {
    return reject('invalid', 'MALFORMED_COMMAND', `Expected a NewRun command, got ${cmd.type}.`);
  }
  if (cmd.rulesVersion !== RULES_VERSION || cmd.balanceVersion !== BALANCE_VERSION) {
    return reject(
      'version_mismatch',
      'UNSUPPORTED_VERSION',
      `This engine supports rules ${RULES_VERSION}, balance ${BALANCE_VERSION}.`,
    );
  }

  const bars = START_BOARD.map((b) => ({ ...b }));
  const first = nextPreview(source, 1, 0, bars, seedPrng(cmd.seed), {
    level: 1,
    unlockRows: Math.min(UNLOCK_ROWS_CAP, cmd.unlockBaseRows),
    guardianCharges: 0,
  });
  const state: GameState = {
    schemaVersion: SCHEMA_VERSION,
    rulesVersion: RULES_VERSION,
    balanceVersion: BALANCE_VERSION,
    runId: cmd.runId,
    seed: cmd.seed,
    prngState: first.prngState,
    phase: 'READY',
    turnNumber: 0,
    bars,
    nextRow: first.row,
    score: 0,
    rowsClearedTotal: 0,
    level: 1,
    gameOverReason: null,
    nextBarId: START_BOARD.length + 1,
    nextPreviewId: 2,
    unlockBaseRows: cmd.unlockBaseRows,
    guardianCharges: 0,
  };
  // The fixed starting board always has legal slides, so a run never starts deadlocked.
  const t = new Transcript(0);
  t.emit('PreviewLocked', { previewId: 1, rowDefinition: first.row });
  return { status: 'accepted', state, events: t.events, rejection: null };
}

/**
 * Validates an untrusted save and returns a detached state (02 R10, CONTRACT §6). The save is
 * read exactly once, into a canonical JSON copy; every check runs on that copy and that copy is
 * returned (Codex G3-01, G3-03). Order (ADR-0017): unreadable or not plain JSON data →
 * INVALID_SNAPSHOT; schemaVersion present and ≠ 2 → UNSUPPORTED_SCHEMA; rules/balance version
 * ≠ 2.0 → UNSUPPORTED_VERSION; anything else failing validateGameState → INVALID_SNAPSHOT.
 * Never throws.
 */
export function restoreRun(snapshot: unknown): RestoreResult {
  const incompatible = (
    reason: 'UNSUPPORTED_SCHEMA' | 'UNSUPPORTED_VERSION' | 'INVALID_SNAPSHOT',
    issues: readonly string[],
  ): RestoreResult => ({ status: 'incompatible', reason, issues });

  let copy: unknown;
  try {
    copy = JSON.parse(canonicalJson(snapshot));
  } catch {
    return incompatible('INVALID_SNAPSHOT', ['snapshot: not readable as plain JSON data']);
  }
  if (typeof copy === 'object' && copy !== null && !Array.isArray(copy)) {
    const s = copy as Record<string, unknown>;
    if (Object.hasOwn(s, 'schemaVersion') && s.schemaVersion !== SCHEMA_VERSION) {
      return incompatible('UNSUPPORTED_SCHEMA', [
        `This engine reads schema ${SCHEMA_VERSION} saves.`,
      ]);
    }
    if (
      (Object.hasOwn(s, 'rulesVersion') && s.rulesVersion !== RULES_VERSION) ||
      (Object.hasOwn(s, 'balanceVersion') && s.balanceVersion !== BALANCE_VERSION)
    ) {
      return incompatible('UNSUPPORTED_VERSION', [
        `This engine supports rules ${RULES_VERSION}, balance ${BALANCE_VERSION}.`,
      ]);
    }
  }
  const checked = validateGameState(copy);
  if (!checked.ok) return incompatible('INVALID_SNAPSHOT', checked.issues);
  return { status: 'ok', state: checked.value };
}

/** A detached copy of the state in canonical key order: the save format (CONTRACT §6). */
export function getStateSnapshot(state: GameState): GameState {
  return detached(state);
}

/** The engine bound to a preview source: the seeded generator unless a fixture is given. */
export function createEngine(source: PreviewSource = seededPreviewSource): Engine {
  return {
    enumerateLegalMoves,
    validateSubmitMove,
    validateAdvanceRow,
    submitMove: (state, command) => submitMove(state, command, source),
    advanceRow: (state, command) => advanceRow(state, command, source),
    validateRevive,
    revive: (state, command) => revive(state, command, source),
    newRun: (command) => newRun(command, source),
    restoreRun,
    getStateSnapshot,
  };
}
