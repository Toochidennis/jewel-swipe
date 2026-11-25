/**
 * Runtime validators for the preliminary contract. They check shape and the canonical
 * state invariants (02 R01, R06, R07, R08, R11). They never mutate or throw (see guarded), and they
 * implement no movement, gravity or clearing.
 */
import { BOARD_HEIGHT, BOARD_WIDTH, CONTRACTS_VERSION, SCHEMA_VERSION } from './constants';
import type {
  Bar,
  ContractFixture,
  GameCommand,
  GameEvent,
  GameEventType,
  GameState,
  RowDefinition,
  ValidationResult,
} from './types';

type Issues = string[];
type Fields = Record<string, unknown>;

/** A plain object (F-05): exactly what canonicalJson accepts as an object. */
const isRecord = (v: unknown): v is Fields => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};
/** A dense array: no holes and no extra properties (JSON arrays always qualify). */
const isList = (v: unknown): v is unknown[] => {
  if (!Array.isArray(v) || Object.keys(v).length !== v.length) return false;
  for (let i = 0; i < v.length; i++) if (!Object.hasOwn(v, i)) return false;
  return true;
};
const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
const inRange = (v: unknown, min: number, max: number): v is number =>
  isInt(v) && v >= min && v <= max;
const isPositive = (v: unknown): v is number => isInt(v) && v >= 1;
const isNonNegative = (v: unknown): v is number => isInt(v) && v >= 0;
const isUint32 = (v: unknown): v is number => inRange(v, 0, 0xffffffff);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isRunId = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const LAST_X = BOARD_WIDTH - 1;
const LAST_Y = BOARD_HEIGHT - 1;

function done<T>(value: unknown, issues: Issues): ValidationResult<T> {
  return issues.length === 0 ? { ok: true, value: value as T } : { ok: false, issues };
}

function check(condition: boolean, message: string, issues: Issues): void {
  if (!condition) issues.push(message);
}

function checkKeys(
  obj: Fields,
  keys: readonly string[],
  path: string,
  issues: Issues,
  optional: readonly string[] = [],
): void {
  for (const k of keys) check(Object.hasOwn(obj, k), `${path}: missing field "${k}"`, issues);
  for (const k of Object.keys(obj)) {
    check(keys.includes(k) || optional.includes(k), `${path}: unexpected field "${k}"`, issues);
  }
}

/** Strictly ascending integers in [min, max]; optionally non-empty. */
function isAscending(v: unknown, min: number, max: number, nonEmpty: boolean): v is number[] {
  if (!isList(v) || (nonEmpty && v.length === 0)) return false;
  let previous = min - 1;
  for (const n of v) {
    if (!inRange(n, min, max) || n <= previous) return false;
    previous = n;
  }
  return true;
}

// ------------------------------------------------------------------ bars and rows

function checkBar(b: unknown, path: string, issues: Issues): b is Bar {
  if (!isRecord(b)) {
    issues.push(`${path}: expected object`);
    return false;
  }
  const before = issues.length;
  checkKeys(b, ['id', 'x', 'y', 'length', 'styleId'], path, issues);
  check(isPositive(b.id), `${path}.id: expected positive integer`, issues);
  check(inRange(b.y, 0, LAST_Y), `${path}.y: expected integer 0..${LAST_Y}`, issues);
  checkSpan(b, path, issues);
  return issues.length === before;
}

/** x, length, styleId and right-edge checks shared by bars and row segments. */
function checkSpan(s: Fields, path: string, issues: Issues): void {
  const x = s.x;
  const length = s.length;
  check(inRange(x, 0, LAST_X), `${path}.x: expected integer 0..${LAST_X}`, issues);
  check(inRange(length, 1, 4), `${path}.length: expected integer 1..4`, issues);
  check(isNonNegative(s.styleId), `${path}.styleId: expected non-negative integer`, issues);
  if (inRange(x, 0, LAST_X) && inRange(length, 1, 4)) {
    check(x + length <= BOARD_WIDTH, `${path}: extends past column ${LAST_X}`, issues);
  }
}

function rowImpl(value: unknown, path: string): ValidationResult<RowDefinition> {
  if (!isRecord(value)) return { ok: false, issues: [`${path}: expected object`] };
  const issues: Issues = [];
  checkKeys(value, ['previewId', 'bars'], path, issues);
  check(isPositive(value.previewId), `${path}.previewId: expected positive integer`, issues);
  const bars = value.bars;
  if (!isList(bars)) {
    issues.push(`${path}.bars: expected array`);
    return done(value, issues);
  }
  const before = issues.length;
  bars.forEach((s: unknown, i) => {
    const p = `${path}.bars[${i}]`;
    if (!isRecord(s)) issues.push(`${p}: expected object`);
    else {
      checkKeys(s, ['x', 'length', 'styleId'], p, issues);
      checkSpan(s, p, issues);
    }
  });
  if (issues.length > before) return done(value, issues);

  const segments = bars as { x: number; length: number }[];
  const sorted = segments.every((s, i) => {
    const prev = segments[i - 1];
    return prev === undefined || s.x >= prev.x + prev.length;
  });
  if (!sorted) {
    issues.push(`${path}.bars: segments must be sorted and non-overlapping`);
    return done(value, issues);
  }
  const empty = BOARD_WIDTH - segments.reduce((n, s) => n + s.length, 0);
  check(empty >= 1 && empty <= 3, `${path}: must have 1-3 empty cells (has ${empty})`, issues);
  check(
    segments.some((s) => s.length <= 2),
    `${path}: must contain a bar of length 1 or 2`,
    issues,
  );
  return done(value, issues);
}

/** Overlap, full rows, support and top-row rules for a resolved board (02 R01, R04, R08, R11). */
function checkBoard(bars: readonly Bar[], phase: unknown, issues: Issues): void {
  const cells: boolean[] = new Array<boolean>(BOARD_WIDTH * BOARD_HEIGHT).fill(false);
  const row = (y: number) => cells.slice(y * BOARD_WIDTH, (y + 1) * BOARD_WIDTH);
  let overlap = false;
  for (const b of bars) {
    for (let c = b.x; c < b.x + b.length; c++) {
      const at = b.y * BOARD_WIDTH + c;
      if (cells[at]) {
        issues.push(`bars: overlap at (${c}, ${b.y})`);
        overlap = true;
      }
      cells[at] = true;
    }
  }
  if (overlap) return;

  for (let y = 0; y < BOARD_HEIGHT; y++) {
    check(!row(y).every(Boolean), `bars: full row ${y} in a resolved state`, issues);
  }
  bars.forEach((b, i) => {
    const supported =
      b.y === LAST_Y ||
      row(b.y + 1)
        .slice(b.x, b.x + b.length)
        .some(Boolean);
    check(supported, `bars[${i}]: unsupported bar ${b.id} in a resolved state`, issues);
  });
  const topOccupied = row(0).some(Boolean);
  if (phase === 'READY') {
    check(!topOccupied, 'bars: top row (y=0) must be empty when phase is READY', issues);
  } else if (phase === 'GAME_OVER') {
    check(topOccupied, 'bars: top row (y=0) must be occupied when phase is GAME_OVER', issues);
  }
}

// ------------------------------------------------------------------ state

const STATE_KEYS = [
  'schemaVersion',
  'rulesVersion',
  'balanceVersion',
  'runId',
  'seed',
  'prngState',
  'phase',
  'turnNumber',
  'bars',
  'nextRow',
  'score',
  'rowsClearedTotal',
  'level',
  'gameOverReason',
  'nextBarId',
  'nextPreviewId',
];

function stateImpl(value: unknown): ValidationResult<GameState> {
  if (!isRecord(value)) return { ok: false, issues: ['state: expected object'] };
  const s = value;
  const issues: Issues = [];
  checkKeys(s, STATE_KEYS, 'state', issues);
  check(s.schemaVersion === SCHEMA_VERSION, `schemaVersion: expected ${SCHEMA_VERSION}`, issues);
  check(isText(s.rulesVersion), 'rulesVersion: expected non-empty string', issues);
  check(isText(s.balanceVersion), 'balanceVersion: expected non-empty string', issues);
  check(isRunId(s.runId), 'runId: expected 1-64 characters of [A-Za-z0-9_-]', issues);
  check(isUint32(s.seed), 'seed: expected unsigned 32-bit integer', issues);
  checkPrng(s.prngState, issues);
  check(
    s.phase === 'READY' || s.phase === 'GAME_OVER',
    'phase: expected "READY" or "GAME_OVER"',
    issues,
  );
  check(isNonNegative(s.turnNumber), 'turnNumber: expected non-negative integer', issues);
  check(isNonNegative(s.score), 'score: expected non-negative integer', issues);
  check(
    isNonNegative(s.rowsClearedTotal),
    'rowsClearedTotal: expected non-negative integer',
    issues,
  );
  const expectedLevel = isNonNegative(s.rowsClearedTotal)
    ? 1 + Math.floor(s.rowsClearedTotal / 10)
    : s.level;
  check(
    isPositive(s.level) && s.level === expectedLevel,
    'level: must equal 1 + floor(rowsClearedTotal / 10)',
    issues,
  );
  if (isNonNegative(s.score) && isNonNegative(s.rowsClearedTotal)) {
    // F-03 (CR-003): every cleared row earns at least 8, and every award is a multiple of 8
    check(
      s.rowsClearedTotal === 0
        ? s.score === 0
        : s.score >= 8 * s.rowsClearedTotal && s.score % 8 === 0,
      'score: must be 0 with no cleared rows, else a multiple of 8 and at least 8 per cleared row',
      issues,
    );
  }
  check(isPositive(s.nextBarId), 'nextBarId: expected positive integer', issues);
  check(isPositive(s.nextPreviewId), 'nextPreviewId: expected positive integer', issues);

  const bars = checkBars(s.bars, issues);
  if (bars !== null && isPositive(s.nextBarId)) {
    const limit = s.nextBarId;
    check(
      bars.every((b) => b.id < limit),
      'nextBarId: must exceed every bar id',
      issues,
    );
  }

  if (s.phase === 'READY') {
    check(s.gameOverReason === null, 'gameOverReason: must be null when phase is READY', issues);
    if (s.nextRow === null) issues.push('nextRow: required when phase is READY');
    else {
      const row = rowImpl(s.nextRow, 'nextRow');
      if (!row.ok) issues.push(...row.issues);
      else if (isPositive(s.nextPreviewId)) {
        check(
          row.value.previewId === s.nextPreviewId - 1,
          'nextRow.previewId: must equal nextPreviewId - 1 (the most recently allocated preview id)',
          issues,
        );
      }
    }
  } else if (s.phase === 'GAME_OVER') {
    check(s.nextRow === null, 'nextRow: must be null when phase is GAME_OVER', issues);
    check(
      !isNonNegative(s.turnNumber) || s.turnNumber >= 1,
      'turnNumber: must be at least 1 when phase is GAME_OVER',
      issues,
    );
    check(
      s.gameOverReason === 'TOP_ROW_OCCUPIED',
      'gameOverReason: expected "TOP_ROW_OCCUPIED" when phase is GAME_OVER',
      issues,
    );
  }
  if (bars !== null) checkBoard(bars, s.phase, issues);
  return done(value, issues);
}

function checkPrng(p: unknown, issues: Issues): void {
  if (!isRecord(p)) {
    issues.push('prngState: expected object');
    return;
  }
  checkKeys(p, ['algorithm', 'words'], 'prngState', issues);
  check(p.algorithm === 'sfc32', 'prngState.algorithm: expected "sfc32"', issues);
  const words = p.words;
  check(
    isList(words) && words.length === 4 && words.every(isUint32),
    'prngState.words: expected 4 unsigned 32-bit integers',
    issues,
  );
}

/** Returns the bars when every bar is structurally valid, else null (board checks are skipped). */
function checkBars(value: unknown, issues: Issues): readonly Bar[] | null {
  if (!isList(value)) {
    issues.push('bars: expected array');
    return null;
  }
  const valid = value.map((b: unknown, i) => checkBar(b, `bars[${i}]`, issues)).every(Boolean);
  if (!valid) return null;
  const bars = value as Bar[];
  let previousId = 0;
  let ascending = true;
  for (const b of bars) {
    if (b.id <= previousId) ascending = false;
    previousId = b.id;
  }
  check(ascending, 'bars: ids must be strictly ascending', issues);
  return bars;
}

// ------------------------------------------------------------------ commands

const COMMAND_KEYS: Readonly<Record<GameCommand['type'], readonly string[]>> = {
  NewRun: ['type', 'runId', 'seed', 'rulesVersion', 'balanceVersion'],
  SubmitMove: ['type', 'runId', 'expectedTurn', 'blockId', 'targetX'],
  AdvanceRow: ['type', 'runId', 'expectedTurn'],
};

const hasKey = <T extends object>(obj: T, key: unknown): key is keyof T =>
  typeof key === 'string' && Object.hasOwn(obj, key);

/** Shape only. A well-formed command can still be rejected by the engine (e.g. OUT_OF_BOUNDS). */
function commandImpl(value: unknown): ValidationResult<GameCommand> {
  if (!isRecord(value)) return { ok: false, issues: ['command: expected object'] };
  const type = value.type;
  if (!hasKey(COMMAND_KEYS, type)) {
    return { ok: false, issues: ['command.type: expected "NewRun", "SubmitMove" or "AdvanceRow"'] };
  }
  const issues: Issues = [];
  checkKeys(value, COMMAND_KEYS[type], 'command', issues);
  check(isRunId(value.runId), 'command.runId: expected 1-64 characters of [A-Za-z0-9_-]', issues);
  if (type === 'NewRun') {
    check(isUint32(value.seed), 'command.seed: expected unsigned 32-bit integer', issues);
    check(isText(value.rulesVersion), 'command.rulesVersion: expected non-empty string', issues);
    check(
      isText(value.balanceVersion),
      'command.balanceVersion: expected non-empty string',
      issues,
    );
  } else {
    check(
      isNonNegative(value.expectedTurn),
      'command.expectedTurn: expected non-negative integer',
      issues,
    );
    if (type === 'SubmitMove') {
      check(isPositive(value.blockId), 'command.blockId: expected positive integer', issues);
      check(isInt(value.targetX), 'command.targetX: expected integer', issues);
    }
  }
  return done(value, issues);
}

// ------------------------------------------------------------------ events

type PayloadCheck = (p: Fields, issues: Issues) => void;

const positive = (p: Fields, key: string, issues: Issues) =>
  check(isPositive(p[key]), `payload.${key}: expected positive integer`, issues);
const nonNegative = (p: Fields, key: string, issues: Issues) =>
  check(isNonNegative(p[key]), `payload.${key}: expected non-negative integer`, issues);

const PAYLOAD_CHECKS: Readonly<
  Record<
    GameEventType,
    { keys: readonly string[]; optional?: readonly string[]; check: PayloadCheck }
  >
> = {
  TurnStarted: { keys: ['turnNumber'], check: (p, i) => positive(p, 'turnNumber', i) },
  MoveCommitted: {
    keys: ['blockId', 'fromX', 'toX'],
    check: (p, i) => {
      positive(p, 'blockId', i);
      check(inRange(p.fromX, 0, LAST_X), `payload.fromX: expected integer 0..${LAST_X}`, i);
      check(inRange(p.toX, 0, LAST_X), `payload.toX: expected integer 0..${LAST_X}`, i);
      check(p.fromX !== p.toX, 'payload: fromX and toX must differ', i);
    },
  },
  RowAdvanced: { keys: ['previewId'], check: (p, i) => positive(p, 'previewId', i) },
  BarsFell: {
    keys: ['tickNumber', 'moves'],
    check: (p, i) => {
      positive(p, 'tickNumber', i);
      const moves = p.moves;
      if (!isList(moves) || moves.length === 0) {
        i.push('payload.moves: expected non-empty array');
        return;
      }
      moves.forEach((m: unknown, k) => checkFall(m, `payload.moves[${k}]`, i));
      const ids = moves.map((m: unknown) => (isRecord(m) ? m.blockId : null));
      check(
        isAscending(ids, 1, Number.MAX_SAFE_INTEGER, true),
        'payload.moves: blockIds must be strictly ascending',
        i,
      );
    },
  },
  RowsCleared: {
    keys: ['waveIndex', 'rowIndices', 'removedBarIds', 'pointsAwarded'],
    check: (p, i) => {
      positive(p, 'waveIndex', i);
      check(
        isAscending(p.rowIndices, 0, LAST_Y, true),
        `payload.rowIndices: expected non-empty strictly ascending integers 0..${LAST_Y}`,
        i,
      );
      check(
        isAscending(p.removedBarIds, 1, Number.MAX_SAFE_INTEGER, true),
        'payload.removedBarIds: expected non-empty strictly ascending positive integers',
        i,
      );
      nonNegative(p, 'pointsAwarded', i);
    },
  },
  ScoreChanged: {
    keys: ['from', 'to', 'delta'],
    check: (p, i) => {
      for (const k of ['from', 'to', 'delta']) nonNegative(p, k, i);
      if (isNonNegative(p.from) && isNonNegative(p.to) && isNonNegative(p.delta)) {
        check(p.to === p.from + p.delta, 'payload: to must equal from + delta', i);
      }
    },
  },
  LevelChanged: {
    keys: ['fromLevel', 'toLevel'],
    check: (p, i) => {
      positive(p, 'fromLevel', i);
      positive(p, 'toLevel', i);
      if (isPositive(p.fromLevel) && isPositive(p.toLevel)) {
        check(p.toLevel > p.fromLevel, 'payload: toLevel must exceed fromLevel', i);
      }
    },
  },
  BoardShiftedUp: {
    keys: ['barIds', 'fromRows', 'toRows'],
    check: (p, i) => {
      const { barIds, fromRows, toRows } = p;
      check(
        isAscending(barIds, 1, Number.MAX_SAFE_INTEGER, false),
        'payload.barIds: expected strictly ascending positive integers',
        i,
      );
      const rowsOk = (v: unknown, min: number, max: number): v is number[] =>
        isList(v) && v.every((n) => inRange(n, min, max));
      check(rowsOk(fromRows, 1, LAST_Y), `payload.fromRows: expected integers 1..${LAST_Y}`, i);
      check(rowsOk(toRows, 0, LAST_Y - 1), `payload.toRows: expected integers 0..${LAST_Y - 1}`, i);
      if (!isList(barIds) || !isList(fromRows) || !isList(toRows)) return;
      if (barIds.length !== fromRows.length || barIds.length !== toRows.length) {
        i.push('payload: barIds, fromRows and toRows must have the same length');
        return;
      }
      if (rowsOk(fromRows, 1, LAST_Y) && rowsOk(toRows, 0, LAST_Y - 1)) {
        check(
          fromRows.every((r, k) => toRows[k] === r - 1),
          'payload: toRows[i] must equal fromRows[i] - 1',
          i,
        );
      }
    },
  },
  RowInserted: {
    keys: ['previewId', 'bars'],
    check: (p, i) => {
      positive(p, 'previewId', i);
      const bars = p.bars;
      if (!isList(bars) || bars.length === 0) {
        i.push('payload.bars: expected non-empty array');
        return;
      }
      const valid = bars
        .map((b: unknown, k) => {
          const ok = checkBar(b, `payload.bars[${k}]`, i);
          if (ok) check(b.y === LAST_Y, `payload.bars[${k}]: must be on row ${LAST_Y}`, i);
          return ok;
        })
        .every(Boolean);
      if (!valid) return;
      const list = bars as Bar[];
      const ordered = list.every((b, k) => {
        const prev = list[k - 1];
        return prev === undefined || (b.id > prev.id && b.x >= prev.x + prev.length);
      });
      check(ordered, 'payload.bars: ids and x must be strictly ascending and non-overlapping', i);
      if (ordered) {
        const segments = list.map((b) => ({ x: b.x, length: b.length, styleId: b.styleId }));
        i.push(...issuesOf(rowImpl({ previewId: 1, bars: segments }, 'payload.bars')));
      }
    },
  },
  PreviewLocked: {
    keys: ['previewId', 'rowDefinition'],
    check: (p, i) => {
      positive(p, 'previewId', i);
      const row = rowImpl(p.rowDefinition, 'payload.rowDefinition');
      if (!row.ok) i.push(...row.issues);
      else
        check(
          row.value.previewId === p.previewId,
          'payload: previewId must match rowDefinition.previewId',
          i,
        );
    },
  },
  DeadlockDetected: { keys: [], check: () => undefined },
  DeadlockCleared: { keys: [], check: () => undefined },
  GameEnded: {
    keys: ['reason'],
    check: (p, i) =>
      check(p.reason === 'TOP_ROW_OCCUPIED', 'payload.reason: expected "TOP_ROW_OCCUPIED"', i),
  },
};

function checkFall(m: unknown, path: string, issues: Issues): void {
  if (!isRecord(m)) {
    issues.push(`${path}: expected object`);
    return;
  }
  checkKeys(m, ['blockId', 'fromY', 'toY'], path, issues);
  check(isPositive(m.blockId), `${path}.blockId: expected positive integer`, issues);
  check(
    inRange(m.fromY, 0, LAST_Y - 1),
    `${path}.fromY: expected integer 0..${LAST_Y - 1}`,
    issues,
  );
  if (inRange(m.fromY, 0, LAST_Y - 1)) {
    check(m.toY === m.fromY + 1, `${path}: toY must equal fromY + 1`, issues);
  }
}

function eventImpl(value: unknown): ValidationResult<GameEvent> {
  if (!isRecord(value)) return { ok: false, issues: ['event: expected object'] };
  const issues: Issues = [];
  checkKeys(value, ['type', 'turn', 'sequence', 'payload'], 'event', issues);
  check(isNonNegative(value.turn), 'event.turn: expected non-negative integer', issues);
  check(isNonNegative(value.sequence), 'event.sequence: expected non-negative integer', issues);
  const type = value.type;
  if (!hasKey(PAYLOAD_CHECKS, type)) issues.push('event.type: unknown event type');
  else if (!isRecord(value.payload)) issues.push('event.payload: expected object');
  else {
    const spec = PAYLOAD_CHECKS[type];
    checkKeys(value.payload, spec.keys, 'payload', issues, spec.optional);
    spec.check(value.payload, issues);
  }
  return done(value, issues);
}

// ------------------------------------------------------------------ transcripts

const BODY = new Set<GameEventType>(['BarsFell', 'RowsCleared', 'ScoreChanged']);
const ENDINGS = new Set([
  'GameEnded',
  'PreviewLocked',
  'PreviewLocked,DeadlockDetected',
  'PreviewLocked,DeadlockCleared',
]);

/**
 * Validates one accepted turn's transcript against the canonical order (02 R09):
 * TurnStarted, MoveCommitted|RowAdvanced, [falls/waves], BoardShiftedUp, RowInserted,
 * [falls/waves], [LevelChanged], then GameEnded or PreviewLocked [+ deadlock event].
 */
function transcriptImpl(value: unknown): ValidationResult<readonly GameEvent[]> {
  if (!isList(value) || value.length === 0) {
    return { ok: false, issues: ['transcript: expected non-empty array'] };
  }
  const issues: Issues = [];
  value.forEach((e: unknown, i) => {
    const r = eventImpl(e);
    if (!r.ok) issues.push(...r.issues.map((m) => `events[${i}]: ${m}`));
  });
  if (issues.length > 0) return done(value, issues);

  const events = value as [GameEvent, ...GameEvent[]];
  const first = events[0];
  const turn = first.turn;
  events.forEach((e, i) => {
    check(e.turn === turn, `events[${i}]: turn must be ${turn}`, issues);
    check(e.sequence === i, `events[${i}]: sequence must be ${i}`, issues);
  });
  if (first.type !== 'TurnStarted') issues.push('events[0] must be TurnStarted');
  else
    check(first.payload.turnNumber === turn, 'TurnStarted.turnNumber must equal the turn', issues);
  const action = events[1]?.type;
  check(
    action === 'MoveCommitted' || action === 'RowAdvanced',
    'events[1] must be MoveCommitted or RowAdvanced',
    issues,
  );

  const types = events.map((e) => e.type);
  const shift = types.indexOf('BoardShiftedUp');
  const single = (t: GameEventType) => types.filter((x) => x === t).length === 1;
  if (!single('BoardShiftedUp') || !single('RowInserted') || types[shift + 1] !== 'RowInserted') {
    issues.push('needs exactly one BoardShiftedUp followed by RowInserted');
    return done(value, issues);
  }
  types.slice(2, shift).forEach((t, k) => {
    check(BODY.has(t), `events[${k + 2}]: ${t} is not allowed here`, issues);
  });
  if (action === 'RowAdvanced' && shift > 2) {
    issues.push('no pre-insertion BarsFell, RowsCleared or ScoreChanged after RowAdvanced');
  }
  const after = types.slice(shift + 2);
  const bodyLength = after.findIndex((t) => !BODY.has(t));
  const tail = bodyLength === -1 ? [] : after.slice(bodyLength);
  const ending = (tail[0] === 'LevelChanged' ? tail.slice(1) : tail).join(',');
  check(
    ENDINGS.has(ending),
    'must end with GameEnded, or PreviewLocked optionally followed by DeadlockDetected or DeadlockCleared (after at most one LevelChanged)',
    issues,
  );
  check(
    !ending.endsWith('DeadlockCleared') || action === 'RowAdvanced',
    'DeadlockCleared is only valid after RowAdvanced',
    issues,
  );
  check(
    action !== 'RowAdvanced' || ending !== 'PreviewLocked',
    'an Advance turn must end with DeadlockDetected or DeadlockCleared after PreviewLocked',
    issues,
  );
  const inserted = events[shift + 1];
  const advanced = events[1];
  const locked = events.find((e) => e.type === 'PreviewLocked');
  if (inserted?.type === 'RowInserted') {
    if (advanced?.type === 'RowAdvanced') {
      check(
        advanced.payload.previewId === inserted.payload.previewId,
        'RowAdvanced.previewId must equal RowInserted.previewId',
        issues,
      );
    }
    if (locked?.type === 'PreviewLocked') {
      check(
        locked.payload.previewId === inserted.payload.previewId + 1,
        'PreviewLocked.previewId must equal RowInserted.previewId + 1',
        issues,
      );
    }
  }
  check(
    !types.includes('LevelChanged') || types.includes('RowsCleared'),
    'LevelChanged requires a RowsCleared in the same turn',
    issues,
  );
  checkCounters(events, issues);
  return done(value, issues);
}

/**
 * NewRun's events (turn 0): `PreviewLocked` for preview id 1, optionally followed by
 * `DeadlockDetected` (CONTRACT §5).
 */
function runStartImpl(value: unknown): ValidationResult<readonly GameEvent[]> {
  if (!isList(value) || value.length === 0) {
    return { ok: false, issues: ['run start: expected non-empty array'] };
  }
  const issues: Issues = [];
  value.forEach((e: unknown, i) => {
    const r = eventImpl(e);
    if (!r.ok) issues.push(...r.issues.map((m) => `events[${i}]: ${m}`));
  });
  if (issues.length > 0) return done(value, issues);
  const events = value as GameEvent[];
  events.forEach((e, i) => {
    check(e.turn === 0, `events[${i}]: turn must be 0`, issues);
    check(e.sequence === i, `events[${i}]: sequence must be ${i}`, issues);
  });
  const types = events.map((e) => e.type).join(',');
  check(
    types === 'PreviewLocked' || types === 'PreviewLocked,DeadlockDetected',
    'run start: expected PreviewLocked, optionally followed by DeadlockDetected',
    issues,
  );
  const first = events[0];
  if (first?.type === 'PreviewLocked') {
    check(first.payload.previewId === 1, 'run start: the first preview id must be 1', issues);
  }
  return done(value, issues);
}

/** Ids an event refers to as existing bars (they must not have been removed earlier). */
function referencedIds(e: GameEvent): readonly number[] {
  switch (e.type) {
    case 'MoveCommitted':
      return [e.payload.blockId];
    case 'BarsFell':
      return e.payload.moves.map((m) => m.blockId);
    case 'BoardShiftedUp':
      return e.payload.barIds;
    case 'RowsCleared':
      return e.payload.removedBarIds;
    default:
      return [];
  }
}

/**
 * Numbering, scoring consistency and bar identity across the turn:
 * - ticks and waves are numbered 1, 2, … across the turn (02 R04, R07)
 * - F-01: every wave follows a BarsFell since the action, the insertion or the previous
 *   wave; a slide, insertion or clear alone can't fill a row (02 R03, R05)
 * - scoring (02 R07; mandatory from contract 1.0.0): every wave's pointsAwarded follows the
 *   formula and is followed by its ScoreChanged
 * - F-02: removed bars are never referenced again; inserted ids are new (02 R01, R11)
 */
function checkCounters(events: readonly GameEvent[], issues: Issues): void {
  let tick = 0;
  let wave = 0;
  let rowsSoFar = 0;
  let fellSinceReset = false;
  let previousTo: number | null = null;
  let maxSeenId = 0;
  const removed = new Set<number>();
  events.forEach((e, i) => {
    for (const id of referencedIds(e)) {
      check(!removed.has(id), `events[${i}]: bar ${id} was already removed`, issues);
      maxSeenId = Math.max(maxSeenId, id);
    }
    if (e.type === 'MoveCommitted' || e.type === 'RowAdvanced') fellSinceReset = false;
    if (e.type === 'BarsFell') {
      tick++;
      fellSinceReset = true;
      check(e.payload.tickNumber === tick, `events[${i}]: tickNumber must be ${tick}`, issues);
    } else if (e.type === 'RowInserted') {
      check(
        e.payload.bars.every((b) => b.id > maxSeenId),
        `events[${i}]: RowInserted ids must be new (above every id earlier in the turn)`,
        issues,
      );
      fellSinceReset = false;
    } else if (e.type === 'RowsCleared') {
      wave++;
      check(e.payload.waveIndex === wave, `events[${i}]: waveIndex must be ${wave}`, issues);
      check(
        fellSinceReset,
        `events[${i}]: RowsCleared without a BarsFell since the last action, insertion or wave`,
        issues,
      );
      fellSinceReset = false;
      for (const id of e.payload.removedBarIds) removed.add(id);
      checkWaveScore(events, i, e.payload, rowsSoFar, wave, issues);
      rowsSoFar += e.payload.rowIndices.length; // events were validated before the counters run
    } else if (e.type === 'ScoreChanged') {
      check(
        events[i - 1]?.type === 'RowsCleared',
        `events[${i}]: ScoreChanged must directly follow RowsCleared`,
        issues,
      );
      check(
        previousTo === null || e.payload.from === previousTo,
        `events[${i}]: ScoreChanged.from must equal the previous ScoreChanged.to`,
        issues,
      );
      previousTo = e.payload.to;
    }
  });
}

/**
 * pointsAwarded per CR-003 (the growth of the turn total 8 × rows × waves), followed by a
 * ScoreChanged with that delta.
 */
function checkWaveScore(
  events: readonly GameEvent[],
  i: number,
  wave: { rowIndices: readonly number[]; pointsAwarded: number },
  rowsBefore: number,
  waveIndex: number,
  issues: Issues,
): void {
  const rows = rowsBefore + wave.rowIndices.length;
  const points = 8 * rows * waveIndex - 8 * rowsBefore * (waveIndex - 1);
  check(
    wave.pointsAwarded === points,
    `events[${i}]: pointsAwarded must be ${points} (CR-003)`,
    issues,
  );
  const next = events[i + 1];
  if (next?.type !== 'ScoreChanged') {
    issues.push(`events[${i}]: RowsCleared must be followed by its ScoreChanged`);
  } else {
    check(
      next.payload.delta === wave.pointsAwarded,
      `events[${i + 1}]: ScoreChanged.delta must equal RowsCleared.pointsAwarded`,
      issues,
    );
  }
}

// ------------------------------------------------------------------ fixtures

const FIXTURE_KEYS = [
  'fixtureId',
  'contractsVersion',
  'kind',
  'normative',
  'specRefs',
  'description',
  'notes',
  'data',
];

function dataIssues(kind: unknown, data: unknown): readonly string[] | null {
  if (kind === 'state') return issuesOf(stateImpl(data));
  if (kind === 'command') return issuesOf(commandImpl(data));
  if (kind === 'replay') return replayIssues(data);
  if (kind !== 'transcript') return null;
  if (!isRecord(data)) return ['expected object'];
  const issues: Issues = [];
  check(Object.hasOwn(data, 'events'), 'missing field "events"', issues);
  for (const k of Object.keys(data)) check(k === 'events', `unexpected field "${k}"`, issues);
  return [...issues, ...issuesOf(transcriptImpl(data.events))];
}

const issuesOf = (r: ValidationResult<unknown>): readonly string[] => (r.ok ? [] : r.issues);

const STATUSES = ['accepted', 'invalid', 'no_op', 'version_mismatch'];

const CHECKSUM = /^[0-9a-f]{8}$/;

/**
 * Shape of a golden replay (ReplayData, contract 1.0.0). Whether it replays correctly is the
 * engine's test. A replay starts from `initialState`, or from a NewRun as its first step
 * (`initialState: null`). A seeded replay has no fixture previews.
 */
function replayIssues(data: unknown): readonly string[] {
  if (!isRecord(data)) return ['expected object'];
  const issues: Issues = [];
  checkKeys(
    data,
    ['previewSource', 'initialState', 'previews', 'steps', 'finalState'],
    'replay',
    issues,
  );
  const prefixed = (prefix: string, list: readonly string[]) =>
    issues.push(...list.map((m) => `${prefix}: ${m}`));
  check(
    data.previewSource === 'fixture' || data.previewSource === 'seeded',
    'previewSource: expected "fixture" or "seeded"',
    issues,
  );
  if (data.initialState !== null) prefixed('initialState', issuesOf(stateImpl(data.initialState)));
  prefixed('finalState', issuesOf(stateImpl(data.finalState)));
  if (!isList(data.previews)) issues.push('previews: expected array');
  else {
    check(
      data.previewSource !== 'seeded' || data.previews.length === 0,
      'previews: must be empty for a seeded replay',
      issues,
    );
    data.previews.forEach((bars, i) =>
      issues.push(...issuesOf(rowImpl({ previewId: 1, bars }, `previews[${i}]`))),
    );
  }
  if (!isList(data.steps) || data.steps.length === 0) {
    issues.push('steps: expected non-empty array');
    return issues.map((m) => m.replace(/^replay: /, ''));
  }
  data.steps.forEach((step, i) => issues.push(...stepIssues(step, `steps[${i}]`, i)));
  const first = data.steps[0];
  const startsWithNewRun =
    isRecord(first) && isRecord(first.command) && first.command.type === 'NewRun';
  check(
    startsWithNewRun === (data.initialState === null),
    'initialState: must be null exactly when the first step is a NewRun',
    issues,
  );
  if (startsWithNewRun) {
    check(first.status === 'accepted', 'steps[0]: the opening NewRun must be accepted', issues);
  }
  return issues.map((m) => m.replace(/^replay: /, ''));
}

function stepIssues(step: unknown, path: string, index: number): readonly string[] {
  if (!isRecord(step)) return [`${path}: expected object`];
  const issues: Issues = [];
  checkKeys(step, ['command', 'status', 'events', 'stateChecksum'], path, issues);
  issues.push(...issuesOf(commandImpl(step.command)).map((m) => `${path}: ${m}`));
  const isNewRun = isRecord(step.command) && step.command.type === 'NewRun';
  check(!isNewRun || index === 0, `${path}: NewRun is only allowed as the first step`, issues);
  check(
    typeof step.status === 'string' && STATUSES.includes(step.status),
    `${path}.status: expected one of ${STATUSES.join(', ')}`,
    issues,
  );
  check(
    typeof step.stateChecksum === 'string' && CHECKSUM.test(step.stateChecksum),
    `${path}.stateChecksum: expected 8 lowercase hex digits`,
    issues,
  );
  if (step.status === 'accepted') {
    const events = isNewRun ? runStartImpl(step.events) : transcriptImpl(step.events);
    issues.push(...issuesOf(events).map((m) => `${path}: ${m}`));
  } else {
    check(
      isList(step.events) && step.events.length === 0,
      `${path}.events: must be empty for a rejected command`,
      issues,
    );
  }
  return issues;
}

function fixtureImpl(value: unknown): ValidationResult<ContractFixture> {
  if (!isRecord(value)) return { ok: false, issues: ['fixture: expected object'] };
  const f = value;
  const issues: Issues = [];
  checkKeys(f, FIXTURE_KEYS, 'fixture', issues);
  check(isText(f.fixtureId), 'fixture.fixtureId: expected non-empty string', issues);
  check(
    f.contractsVersion === CONTRACTS_VERSION,
    `fixture.contractsVersion: expected "${CONTRACTS_VERSION}"`,
    issues,
  );
  check(typeof f.normative === 'boolean', 'fixture.normative: expected boolean', issues);
  check(
    isList(f.specRefs) && f.specRefs.length > 0 && f.specRefs.every(isText),
    'fixture.specRefs: expected non-empty array of strings',
    issues,
  );
  check(isText(f.description), 'fixture.description: expected non-empty string', issues);
  check(typeof f.notes === 'string', 'fixture.notes: expected string', issues);
  const data = dataIssues(f.kind, f.data);
  if (data === null)
    issues.push('fixture.kind: expected "state", "command", "transcript" or "replay"');
  else issues.push(...data.map((m) => `fixture.data: ${m}`));
  return done(value, issues);
}

// ------------------------------------------------------------------ public API

/**
 * Every validator is total: any input, including throwing getters and revoked proxies,
 * yields a ValidationResult. A value that can't be read is reported, never thrown.
 */
function guarded<T>(path: string, fn: (value: unknown) => ValidationResult<T>) {
  return (value: unknown): ValidationResult<T> => {
    try {
      return fn(value);
    } catch {
      return { ok: false, issues: [`${path}: value could not be read`] };
    }
  };
}

export function validateRowDefinition(
  value: unknown,
  path = 'row',
): ValidationResult<RowDefinition> {
  return guarded(path, (v) => rowImpl(v, path))(value);
}
export const validateGameState = guarded('state', stateImpl);
export const validateCommand = guarded('command', commandImpl);
export const validateEvent = guarded('event', eventImpl);
export const validateTranscript = guarded('transcript', transcriptImpl);
export const validateRunStart = guarded('run start', runStartImpl);
export const validateFixture = guarded('fixture', fixtureImpl);
