/**
 * Runtime validators for the preliminary contract. They check shape and the canonical
 * state invariants (02 R01, R06, R07, R08, R11). They never mutate or throw (see guarded), and they
 * implement no movement, gravity or clearing.
 */
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  bountyBonus,
  CONTRACTS_VERSION,
  MAX_BOUNTY_AGE,
  MAX_SPECIALS,
  MAX_SURGES_PER_WAVE,
  PRISM_CAP,
  PRISM_CAP_COMBO,
  resonanceBonus,
  SCHEMA_VERSION,
  sparkBonus,
  SPECIAL_KINDS,
  specialClass,
  REVIVE_ROWS,
  UNLOCK_ROWS_CAP,
} from './constants';
import type {
  Bar,
  EffectArea,
  ContractFixture,
  EventPayloads,
  GameCommand,
  GameEvent,
  GameEventType,
  GameState,
  RowDefinition,
  SpecialKind,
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
const isSpecial = (v: unknown): v is SpecialKind =>
  typeof v === 'string' && (SPECIAL_KINDS as readonly string[]).includes(v);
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
  checkKeys(b, ['id', 'x', 'y', 'length', 'styleId'], path, issues, ['special', 'bountyAge']);
  check(isPositive(b.id), `${path}.id: expected positive integer`, issues);
  check(inRange(b.y, 0, LAST_Y), `${path}.y: expected integer 0..${LAST_Y}`, issues);
  checkSpan(b, path, issues);
  // S-2 (CR-004): a known special; bountyAge present iff the bar is a Bounty, 0..8
  if (Object.hasOwn(b, 'special')) {
    check(isSpecial(b.special), `${path}.special: expected a special kind`, issues);
  }
  const bounty = b.special === 'bounty';
  check(
    bounty === Object.hasOwn(b, 'bountyAge'),
    `${path}: bountyAge is present exactly when the bar is a Bounty`,
    issues,
  );
  if (bounty && Object.hasOwn(b, 'bountyAge')) {
    check(
      inRange(b.bountyAge, 0, MAX_BOUNTY_AGE),
      `${path}.bountyAge: expected integer 0..${MAX_BOUNTY_AGE}`,
      issues,
    );
  }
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
      checkKeys(s, ['x', 'length', 'styleId'], p, issues, ['special']);
      checkSpan(s, p, issues);
      if (Object.hasOwn(s, 'special')) {
        check(isSpecial(s.special), `${p}.special: expected a special kind`, issues);
      }
    }
  });
  if (issues.length > before) return done(value, issues);

  const segments = bars as { x: number; length: number; special?: SpecialKind }[];
  // S-3 (CR-004): at most one special per incoming row
  check(
    segments.filter((g) => g.special !== undefined).length <= 1,
    `${path}: at most one segment may carry a special`,
    issues,
  );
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
  'unlockBaseRows',
  'guardianCharges',
];

function stateImpl(value: unknown): ValidationResult<GameState> {
  if (!isRecord(value)) return { ok: false, issues: ['state: expected object'] };
  const s = value;
  const issues: Issues = [];
  checkKeys(s, STATE_KEYS, 'state', issues, ['revived']);
  // CR-005: the second-chance flag is absent or true
  if (Object.hasOwn(s, 'revived'))
    check(s.revived === true, 'revived: expected true when present', issues);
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
  // S-1 and S-7 (CR-004, ADR-0020)
  check(
    s.guardianCharges === 0 || s.guardianCharges === 1,
    'guardianCharges: expected 0 or 1',
    issues,
  );
  check(
    inRange(s.unlockBaseRows, 0, UNLOCK_ROWS_CAP),
    `unlockBaseRows: expected integer 0..${UNLOCK_ROWS_CAP}`,
    issues,
  );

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
  if (bars !== null) {
    checkBoard(bars, s.phase, issues);
    checkSpecialCounts(bars, s.phase === 'READY' ? s.nextRow : null, s.guardianCharges, issues);
  }
  return done(value, issues);
}

/** S-4 and S-5 (CR-004): at most 3 specials on board + preview; at most one Guardian, none while charged. */
function checkSpecialCounts(
  bars: readonly Bar[],
  nextRow: unknown,
  charges: unknown,
  issues: Issues,
): void {
  const kinds: unknown[] = bars.map((b) => b.special).filter((k) => k !== undefined);
  if (isRecord(nextRow) && isList(nextRow.bars)) {
    for (const g of nextRow.bars) if (isRecord(g) && g.special !== undefined) kinds.push(g.special);
  }
  check(
    kinds.length <= MAX_SPECIALS,
    `specials: at most ${MAX_SPECIALS} on the board and in the locked preview`,
    issues,
  );
  const guardians = kinds.filter((k) => k === 'guardian').length;
  check(guardians <= 1, 'specials: at most one Guardian on the board and in the preview', issues);
  check(
    charges !== 1 || guardians === 0,
    'specials: no Guardian on the board or in the preview while a charge is banked',
    issues,
  );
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
  NewRun: ['type', 'runId', 'seed', 'rulesVersion', 'balanceVersion', 'unlockBaseRows'],
  SubmitMove: ['type', 'runId', 'expectedTurn', 'blockId', 'targetX'],
  AdvanceRow: ['type', 'runId', 'expectedTurn'],
  Revive: ['type', 'runId', 'expectedTurn'],
};

const hasKey = <T extends object>(obj: T, key: unknown): key is keyof T =>
  typeof key === 'string' && Object.hasOwn(obj, key);

/** Shape only. A well-formed command can still be rejected by the engine (e.g. OUT_OF_BOUNDS). */
function commandImpl(value: unknown): ValidationResult<GameCommand> {
  if (!isRecord(value)) return { ok: false, issues: ['command: expected object'] };
  const type = value.type;
  if (!hasKey(COMMAND_KEYS, type)) {
    return {
      ok: false,
      issues: ['command.type: expected "NewRun", "SubmitMove", "AdvanceRow" or "Revive"'],
    };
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
    check(
      inRange(value.unlockBaseRows, 0, UNLOCK_ROWS_CAP),
      `command.unlockBaseRows: expected integer 0..${UNLOCK_ROWS_CAP}`,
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
    keys: ['waveIndex', 'rowIndices', 'removedBarIds', 'pointsAwarded', 'specials'],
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
      const specials = p.specials;
      if (!isList(specials)) {
        i.push('payload.specials: expected array');
        return;
      }
      specials.forEach((g: unknown, k) => {
        const path = `payload.specials[${k}]`;
        if (!isRecord(g)) {
          i.push(`${path}: expected object`);
          return;
        }
        checkKeys(g, ['blockId', 'kind'], path, i);
        check(isSpecial(g.kind), `${path}.kind: expected a special kind`, i);
      });
      const ids = specials.map((g: unknown) => (isRecord(g) ? g.blockId : null));
      check(
        isAscending(ids, 1, Number.MAX_SAFE_INTEGER, false),
        'payload.specials: blockIds must be strictly ascending positive integers',
        i,
      );
      if (isList(p.removedBarIds) && ids.every(isPositive)) {
        const removedIds = p.removedBarIds;
        check(
          ids.every((id) => removedIds.includes(id)),
          'payload.specials: every special bar must be one of the removed bars',
          i,
        );
      }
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
        const segments = list.map((b) => ({
          x: b.x,
          length: b.length,
          styleId: b.styleId,
          ...(b.special === undefined ? {} : { special: b.special }),
        }));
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
  SpecialActivated: {
    keys: ['blockId', 'kind', 'depth', 'waveIndex', 'byBlockId'],
    check: (p, i) => {
      positive(p, 'blockId', i);
      kindOf(p, i);
      depthOf(p, i);
      positive(p, 'waveIndex', i);
      check(
        p.depth === 1 ? p.byBlockId === null : isPositive(p.byBlockId),
        'payload.byBlockId: null at depth 1, the crediting bar id at depth 2',
        i,
      );
    },
  },
  SpecialTargeted: {
    keys: ['blockId', 'kind', 'depth', 'waveIndex', 'area', 'targetBarIds'],
    check: (p, i) => {
      positive(p, 'blockId', i);
      check(
        isSpecial(p.kind) && specialClass(p.kind) === 'removal',
        'payload.kind: expected a removal kind',
        i,
      );
      depthOf(p, i);
      positive(p, 'waveIndex', i);
      checkArea(p.area, p.kind, i);
      check(
        isAscending(p.targetBarIds, 1, Number.MAX_SAFE_INTEGER, false),
        'payload.targetBarIds: expected strictly ascending positive integers',
        i,
      );
    },
  },
  BarsRemovedByEffect: {
    keys: ['depth', 'waveIndex', 'removals'],
    check: (p, i) => {
      depthOf(p, i);
      positive(p, 'waveIndex', i);
      const removals = p.removals;
      if (!isList(removals) || removals.length === 0) {
        i.push('payload.removals: expected non-empty array');
        return;
      }
      removals.forEach((r: unknown, k) => {
        const path = `payload.removals[${k}]`;
        if (!isRecord(r)) {
          i.push(`${path}: expected object`);
          return;
        }
        checkKeys(r, ['blockId', 'byBlockId'], path, i, ['special']);
        check(isPositive(r.byBlockId), `${path}.byBlockId: expected positive integer`, i);
        if (Object.hasOwn(r, 'special')) {
          check(isSpecial(r.special), `${path}.special: expected a special kind`, i);
        }
      });
      check(
        isAscending(
          removals.map((r: unknown) => (isRecord(r) ? r.blockId : null)),
          1,
          Number.MAX_SAFE_INTEGER,
          true,
        ),
        'payload.removals: blockIds must be strictly ascending positive integers',
        i,
      );
    },
  },
  BarsPulled: {
    keys: ['blockId', 'depth', 'waveIndex', 'row', 'anchorX', 'moves'],
    check: (p, i) => {
      positive(p, 'blockId', i);
      depthOf(p, i);
      positive(p, 'waveIndex', i);
      check(inRange(p.row, 0, LAST_Y), `payload.row: expected integer 0..${LAST_Y}`, i);
      check(inRange(p.anchorX, 0, LAST_X), `payload.anchorX: expected integer 0..${LAST_X}`, i);
      const moves = p.moves;
      if (!isList(moves) || moves.length === 0) {
        i.push('payload.moves: expected non-empty array');
        return;
      }
      moves.forEach((m: unknown, k) => {
        const path = `payload.moves[${k}]`;
        if (!isRecord(m)) {
          i.push(`${path}: expected object`);
          return;
        }
        checkKeys(m, ['blockId', 'fromX', 'toX'], path, i);
        check(isPositive(m.blockId), `${path}.blockId: expected positive integer`, i);
        check(
          inRange(m.fromX, 0, LAST_X) && inRange(m.toX, 0, LAST_X) && m.fromX !== m.toX,
          `${path}: fromX and toX must be different integers 0..${LAST_X}`,
          i,
        );
      });
    },
  },
  BonusAwarded: {
    keys: ['source', 'blockId', 'waveIndex', 'basis', 'points'],
    check: (p, i) => {
      check(
        ['spark', 'surge', 'bounty', 'resonance'].includes(p.source as string),
        'payload.source: expected spark, surge, bounty or resonance',
        i,
      );
      check(
        p.source === 'resonance' ? p.blockId === null : isPositive(p.blockId),
        'payload.blockId: null only for resonance',
        i,
      );
      positive(p, 'waveIndex', i);
      nonNegative(p, 'basis', i);
      check(
        isPositive(p.points) && p.points % 8 === 0,
        'payload.points: expected a positive multiple of 8',
        i,
      );
    },
  },
  GuardianCharged: {
    keys: ['blockId', 'depth', 'waveIndex'],
    check: (p, i) => {
      positive(p, 'blockId', i);
      depthOf(p, i);
      positive(p, 'waveIndex', i);
    },
  },
  SpecialFizzled: {
    keys: ['blockId', 'kind', 'reason', 'depth', 'waveIndex'],
    check: (p, i) => {
      positive(p, 'blockId', i);
      kindOf(p, i);
      const reason = p.reason;
      check(
        ['NO_TARGET', 'DEPTH_LIMIT', 'CAP_REACHED', 'GUARDIAN', 'REVIVE'].includes(
          reason as string,
        ),
        'payload.reason: expected NO_TARGET, DEPTH_LIMIT, CAP_REACHED, GUARDIAN or REVIVE',
        i,
      );
      if (reason === 'GUARDIAN' || reason === 'REVIVE') {
        check(
          p.depth === null && p.waveIndex === null,
          `payload: depth and waveIndex are null for ${String(reason)}`,
          i,
        );
      } else {
        depthOf(p, i);
        positive(p, 'waveIndex', i);
        check(reason !== 'DEPTH_LIMIT' || p.depth === 2, 'payload: DEPTH_LIMIT carries depth 2', i);
      }
    },
  },
  BountiesAged: {
    keys: ['bars'],
    check: (p, i) => {
      const bars = p.bars;
      if (!isList(bars) || bars.length === 0) {
        i.push('payload.bars: expected non-empty array');
        return;
      }
      bars.forEach((b: unknown, k) => {
        const path = `payload.bars[${k}]`;
        if (!isRecord(b)) {
          i.push(`${path}: expected object`);
          return;
        }
        checkKeys(b, ['blockId', 'fromAge', 'toAge'], path, i);
        check(
          inRange(b.fromAge, 0, MAX_BOUNTY_AGE - 1) && b.toAge === b.fromAge + 1,
          `${path}: toAge must equal fromAge + 1, at most ${MAX_BOUNTY_AGE}`,
          i,
        );
      });
      check(
        isAscending(
          bars.map((b: unknown) => (isRecord(b) ? b.blockId : null)),
          1,
          Number.MAX_SAFE_INTEGER,
          true,
        ),
        'payload.bars: blockIds must be strictly ascending positive integers',
        i,
      );
    },
  },
  RunRevived: {
    keys: ['rows', 'removedBarIds'],
    check: (p, i) => {
      check(
        isList(p.rows) &&
          p.rows.length === REVIVE_ROWS &&
          p.rows.every((row: unknown, k) => row === k),
        `payload.rows: expected [0..${REVIVE_ROWS - 1}]`,
        i,
      );
      check(
        isAscending(p.removedBarIds, 1, Number.MAX_SAFE_INTEGER, true),
        'payload.removedBarIds: expected non-empty strictly ascending positive integers',
        i,
      );
    },
  },
  GuardianSpent: {
    keys: ['removedBarIds'],
    check: (p, i) =>
      check(
        isAscending(p.removedBarIds, 1, Number.MAX_SAFE_INTEGER, true),
        'payload.removedBarIds: expected non-empty strictly ascending positive integers',
        i,
      ),
  },
};

function kindOf(p: Fields, i: Issues): void {
  check(isSpecial(p.kind), 'payload.kind: expected a special kind', i);
}

function depthOf(p: Fields, i: Issues): void {
  check(p.depth === 1 || p.depth === 2, 'payload.depth: expected 1 or 2', i);
}

/** The §5 area shape each removal kind reports. */
const AREA_SHAPES: Partial<Record<SpecialKind, EffectArea['shape']>> = {
  beam: 'beam',
  nova: 'box',
  comet: 'row',
  drill: 'drill',
  prism: 'style',
};

/** Shape checks of `SpecialTargeted.area` (CR-004 §5.2–5.8); geometry is proven by goldens. */
const AREA_CHECKS: Record<EffectArea['shape'], { keys: readonly string[]; check: PayloadCheck }> = {
  beam: {
    keys: ['shape', 'columns', 'rows', 'fallback'],
    check: (a, i) => {
      fallbackOf(a, i);
      check(
        isAscending(a.columns, 0, LAST_X, true) && a.columns.length <= 2,
        'payload.area.columns: expected 1-2 strictly ascending columns',
        i,
      );
      check(
        // BEAM_RANGE 9 (balance 2.2, owner decision 2026-11-29): up to rows 0..8.
        isAscending(a.rows, 0, LAST_Y - 1, false),
        'payload.area.rows: expected strictly ascending rows in 0..8',
        i,
      );
    },
  },
  box: {
    keys: ['shape', 'xFrom', 'xTo', 'yFrom', 'yTo'],
    check: (a, i) =>
      check(
        inRange(a.xFrom, 0, LAST_X) &&
          inRange(a.xTo, a.xFrom, LAST_X) &&
          inRange(a.yFrom, 0, LAST_Y) &&
          inRange(a.yTo, a.yFrom, LAST_Y),
        'payload.area: expected an in-board box with xFrom <= xTo and yFrom <= yTo',
        i,
      ),
  },
  row: {
    keys: ['shape', 'row'],
    check: (a, i) =>
      check(
        a.row === null || inRange(a.row, 0, LAST_Y),
        'payload.area.row: expected a row 0..9 or null',
        i,
      ),
  },
  drill: {
    keys: ['shape', 'columns', 'hits', 'fallback'],
    check: (a, i) => {
      fallbackOf(a, i);
      const columns = isAscending(a.columns, 0, LAST_X, true) ? a.columns : null;
      check(
        columns !== null && columns.length <= 4,
        'payload.area.columns: expected 1-4 strictly ascending columns',
        i,
      );
      if (columns === null) return;
      check(
        isList(a.hits) &&
          a.hits.length === columns.length &&
          a.hits.every((h, k) => isDrillHit(h, columns[k])),
        'payload.area.hits: expected one {column, blockId, row} per column, blockId and row both null or both set',
        i,
      );
      check(
        a.fallback === null ||
          !isList(a.hits) ||
          a.hits.every((h) => isRecord(h) && h.blockId === null),
        'payload.area.fallback: expected null when a column hits',
        i,
      );
    },
  },
  style: {
    keys: ['shape', 'styleId', 'cap'],
    check: (a, i) =>
      check(
        (a.styleId === null || isNonNegative(a.styleId)) &&
          (a.cap === PRISM_CAP || a.cap === PRISM_CAP_COMBO),
        'payload.area: expected styleId (a non-negative integer or null) and cap 4 or 6',
        i,
      ),
  },
};

/** ADR-0023: the Beam/Drill nearest-bar fallback is a bar id, or null when unused. */
function fallbackOf(a: Fields, i: Issues): void {
  check(
    a.fallback === null || isPositive(a.fallback),
    'payload.area.fallback: expected a bar id or null',
    i,
  );
}

function isDrillHit(h: unknown, column: number | undefined): boolean {
  if (!isRecord(h) || Object.keys(h).length !== 3 || h.column !== column) return false;
  return h.blockId === null ? h.row === null : isPositive(h.blockId) && inRange(h.row, 0, LAST_Y);
}

function checkArea(a: unknown, kind: unknown, i: Issues): void {
  if (!isRecord(a)) {
    i.push('payload.area: expected object');
    return;
  }
  const expected = isSpecial(kind) ? AREA_SHAPES[kind] : undefined;
  if (expected !== undefined) {
    check(
      a.shape === expected,
      `payload.area.shape: expected "${expected}" for ${String(kind)}`,
      i,
    );
  }
  const shape = typeof a.shape === 'string' && Object.hasOwn(AREA_CHECKS, a.shape) ? a.shape : null;
  if (shape === null) {
    i.push('payload.area.shape: expected beam, box, row, drill or style');
    return;
  }
  const spec = AREA_CHECKS[shape as EffectArea['shape']];
  checkKeys(a, spec.keys, 'payload.area', i);
  spec.check(a, i);
}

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

const EFFECTS = new Set<GameEventType>([
  'SpecialActivated',
  'SpecialTargeted',
  'BarsRemovedByEffect',
  'BarsPulled',
  'BonusAwarded',
  'GuardianCharged',
  'SpecialFizzled',
]);

/** Falls, waves, scores and Effect Phase events (a GUARDIAN fizzle belongs to the tail). */
const isBody = (e: GameEvent): boolean =>
  e.type === 'BarsFell' ||
  e.type === 'RowsCleared' ||
  e.type === 'ScoreChanged' ||
  (EFFECTS.has(e.type) && !(e.type === 'SpecialFizzled' && e.payload.reason === 'GUARDIAN'));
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
  check(
    !events.some(
      (e) =>
        e.type === 'RunRevived' || (e.type === 'SpecialFizzled' && e.payload.reason === 'REVIVE'),
    ),
    'RunRevived and REVIVE fizzles belong only to a Revive (validateReviveTranscript)',
    issues,
  );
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
  events.slice(2, shift).forEach((e, k) => {
    check(isBody(e), `events[${k + 2}]: ${e.type} is not allowed here`, issues);
  });
  if (action === 'RowAdvanced' && shift > 2) {
    issues.push('no pre-insertion BarsFell, RowsCleared or ScoreChanged after RowAdvanced');
  }
  const afterEvents = events.slice(shift + 2);
  const bodyLength = afterEvents.findIndex((e) => !isBody(e));
  const tailEvents = bodyLength === -1 ? [] : afterEvents.slice(bodyLength);
  // Tail := [BountiesAged] [LevelChanged] [GuardianSpent SpecialFizzled(GUARDIAN)*] ending
  let at = 0;
  if (tailEvents[at]?.type === 'BountiesAged') at++;
  if (tailEvents[at]?.type === 'LevelChanged') at++;
  const guardianSpent = tailEvents[at]?.type === 'GuardianSpent';
  if (guardianSpent) {
    at++;
    while (tailEvents[at]?.type === 'SpecialFizzled') at++;
  }
  const ending = tailEvents
    .slice(at)
    .map((e) => e.type)
    .join(',');
  check(
    ENDINGS.has(ending),
    'must end with GameEnded, or PreviewLocked optionally followed by DeadlockDetected or DeadlockCleared (after the optional BountiesAged, LevelChanged and Guardian spend)',
    issues,
  );
  check(
    !guardianSpent || ending.startsWith('PreviewLocked'),
    'a Guardian spend must end the turn with PreviewLocked',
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
  checkEffects(events, issues);
  return done(value, issues);
}

// ------------------------------------------------------------------ Effect Phase (CR-004 §8.3–8.4)

interface Activation {
  readonly blockId: number;
  readonly kind: SpecialKind;
  readonly byBlockId: number | null;
}

/** Reads one wave's Effect Phase events in grammar order and records what it consumed. */
class EffectReader {
  readonly used = new Set<number>();
  constructor(
    private readonly events: readonly GameEvent[],
    public pos: number,
    private readonly issues: Issues,
  ) {}

  peek(): GameEvent | undefined {
    return this.events[this.pos];
  }

  /** Takes the next event if it has `type`; otherwise reports `what` and returns undefined. */
  expect<K extends GameEventType>(
    type: K,
    what: string,
  ): Extract<GameEvent, { type: K }> | undefined {
    const e = this.events[this.pos];
    if (e?.type !== type) {
      this.issues.push(`events[${this.pos}]: expected ${what}`);
      return undefined;
    }
    this.used.add(this.pos);
    this.pos++;
    return e as Extract<GameEvent, { type: K }>;
  }

  fail(message: string): void {
    this.issues.push(`events[${this.pos - 1}]: ${message}`);
  }
}

const sameActivations = (a: readonly Activation[], b: readonly Activation[]): boolean =>
  a.length === b.length &&
  a.every(
    (x, k) =>
      x.blockId === b[k]?.blockId && x.kind === b[k]?.kind && x.byBlockId === b[k]?.byBlockId,
  );

const CO_REMOVAL = new Set<SpecialKind>(['beam', 'nova', 'comet', 'drill']);

/**
 * V-1..V-9: every wave's specials activate at depth 1, removed specials at depth 2, later
 * ones fizzle (DEPTH_LIMIT); bookkeeping, removal, union and Magnet groups come in that order
 * and in id order; bonuses follow the formulas and are followed by their ScoreChanged; the
 * resonance bonus follows when n ≥ 2. Effect events outside an Effect Phase are rejected.
 */
function checkEffects(events: readonly GameEvent[], issues: Issues): void {
  const used = new Set<number>();
  events.forEach((e, i) => {
    if (e.type !== 'RowsCleared') return;
    const reader = new EffectReader(events, i + 2, issues);
    readWaveEffects(reader, e.payload, issues);
    for (const k of reader.used) used.add(k);
  });
  let charged = 0;
  let lastTailFizzle = 0;
  events.forEach((e, i) => {
    if (e.type === 'GuardianCharged') charged++;
    const tailFizzle = e.type === 'SpecialFizzled' && e.payload.reason === 'GUARDIAN';
    const free =
      (EFFECTS.has(e.type) && !tailFizzle) ||
      (e.type === 'ScoreChanged' && events[i - 1]?.type === 'BonusAwarded');
    check(!free || used.has(i), `events[${i}]: ${e.type} outside its wave's Effect Phase`, issues);
    if (tailFizzle) {
      const spend = events.slice(0, i).find((x) => x.type === 'GuardianSpent');
      if (spend === undefined) {
        issues.push(`events[${i}]: a GUARDIAN fizzle must follow GuardianSpent`);
      } else {
        // V-9: the fizzled special is one of the bars the spend removed (CR-004 §8.4 item 9)
        check(
          spend.payload.removedBarIds.includes(e.payload.blockId),
          `events[${i}]: a GUARDIAN fizzle must reference a bar removed by GuardianSpent`,
          issues,
        );
      }
      // V-3: id order within the group
      check(
        e.payload.blockId > lastTailFizzle,
        `events[${i}]: GUARDIAN fizzles must be in id order`,
        issues,
      );
      lastTailFizzle = e.payload.blockId;
    }
  });
  check(charged <= 1, 'at most one GuardianCharged per turn', issues);
  check(
    events.filter((e) => e.type === 'GuardianSpent').length <= 1,
    'at most one GuardianSpent per turn',
    issues,
  );
}

function readWaveEffects(
  reader: EffectReader,
  wave: EventPayloads['RowsCleared'],
  issues: Issues,
): void {
  const k = wave.waveIndex;
  let expected: Activation[] = wave.specials.map((g) => ({
    blockId: g.blockId,
    kind: g.kind,
    byBlockId: null,
  }));
  let effective = 0;
  let surges = 0;
  for (let d = 1 as 1 | 2; d <= 2 && expected.length > 0; d = (d + 1) as 1 | 2) {
    const result = readDepth(reader, d, k, wave.pointsAwarded, expected, surges);
    effective += result.effective;
    surges = result.surges;
    expected = result.next;
    if (d === 2) break;
  }
  // DepthLimit: specials removed at depth 2 fizzle, id order
  if (expected.length > 0 && wave.specials.length > 0) {
    for (const a of expected) {
      const f = reader.expect('SpecialFizzled', `SpecialFizzled(DEPTH_LIMIT) for bar ${a.blockId}`);
      if (f !== undefined) {
        const ok =
          f.payload.blockId === a.blockId &&
          f.payload.kind === a.kind &&
          f.payload.reason === 'DEPTH_LIMIT' &&
          f.payload.waveIndex === k;
        if (!ok) reader.fail('DEPTH_LIMIT fizzles must match the depth-2 removals, in id order');
      }
    }
  }
  if (effective >= 2) {
    const b = reader.expect('BonusAwarded', 'the resonance BonusAwarded');
    if (b !== undefined) {
      const ok =
        b.payload.source === 'resonance' &&
        b.payload.waveIndex === k &&
        b.payload.basis === effective &&
        b.payload.points === resonanceBonus(effective);
      if (!ok)
        reader.fail(`resonance must be basis ${effective}, points ${resonanceBonus(effective)}`);
      readBonusScore(reader, b.payload.points);
    }
  }
  check(
    reader.peek()?.type !== 'BonusAwarded',
    `events[${reader.pos}]: unexpected BonusAwarded after the Effect Phase`,
    issues,
  );
}

/**
 * V-1: a companion event (GuardianCharged, BarsPulled, a CAP_REACHED or NO_TARGET fizzle)
 * names its activation's bar and kind and carries its depth and wave.
 */
function checkCompanion(
  reader: EffectReader,
  type: 'GuardianCharged' | 'BarsPulled' | 'SpecialFizzled',
  p: { blockId: number; depth: number | null; waveIndex: number | null; kind?: SpecialKind },
  a: Activation,
  d: number,
  k: number,
): void {
  const ok =
    p.blockId === a.blockId &&
    p.depth === d &&
    p.waveIndex === k &&
    (p.kind === undefined || p.kind === a.kind);
  if (!ok) reader.fail(`${type} must match its activation's bar, kind, depth and wave`);
}

function readBonusScore(reader: EffectReader, points: number): void {
  const sc = reader.expect('ScoreChanged', 'the bonus ScoreChanged');
  if (sc !== undefined && sc.payload.delta !== points) {
    reader.fail('ScoreChanged.delta must equal BonusAwarded.points');
  }
}

function readDepth(
  reader: EffectReader,
  d: 1 | 2,
  k: number,
  pk: number,
  expected: readonly Activation[],
  surgesBefore: number,
): { effective: number; surges: number; next: Activation[] } {
  const seen: Activation[] = [];
  let effective = 0;
  let surges = surgesBefore;
  const credit = new Map<number, number>();
  const prismCap = expected.some((a) => CO_REMOVAL.has(a.kind)) ? PRISM_CAP_COMBO : PRISM_CAP;
  const activationOf = (cls: 'book' | 'removal' | 'magnet') => {
    const e = reader.peek();
    if (e?.type !== 'SpecialActivated' || e.payload.depth !== d || e.payload.waveIndex !== k) {
      return undefined;
    }
    if (specialClass(e.payload.kind) !== cls) return undefined;
    reader.expect('SpecialActivated', 'SpecialActivated');
    const a = { blockId: e.payload.blockId, kind: e.payload.kind, byBlockId: e.payload.byBlockId };
    const previous = seen[seen.length - 1];
    if (
      previous !== undefined &&
      specialClass(previous.kind) === cls &&
      previous.blockId >= a.blockId
    ) {
      reader.fail('activations of one group must be in id order');
    }
    seen.push(a);
    return a;
  };

  // (a) bookkeeping
  for (let a = activationOf('book'); a !== undefined; a = activationOf('book')) {
    if (a.kind === 'guardian') {
      const g = reader.expect('GuardianCharged', 'GuardianCharged');
      if (g !== undefined) checkCompanion(reader, 'GuardianCharged', g.payload, a, d, k);
      continue;
    }
    if (a.kind === 'surge' && surges >= MAX_SURGES_PER_WAVE) {
      const f = reader.expect('SpecialFizzled', 'SpecialFizzled(CAP_REACHED)');
      if (f !== undefined) {
        if (f.payload.reason !== 'CAP_REACHED') {
          reader.fail('a Surge over the cap must fizzle CAP_REACHED');
        }
        checkCompanion(reader, 'SpecialFizzled', f.payload, a, d, k);
      }
      continue;
    }
    const b = reader.expect('BonusAwarded', `BonusAwarded for bar ${a.blockId}`);
    if (b === undefined) continue;
    const { source, blockId, basis, points } = b.payload;
    let ok = source === a.kind && blockId === a.blockId && b.payload.waveIndex === k;
    if (a.kind === 'spark') ok &&= basis === k && points === sparkBonus(k);
    if (a.kind === 'surge') ok &&= basis === pk && points === pk;
    if (a.kind === 'bounty')
      ok &&= inRange(basis, 0, MAX_BOUNTY_AGE) && points === bountyBonus(basis);
    if (!ok) reader.fail(`BonusAwarded for ${a.kind} must follow its formula`);
    if (a.kind === 'surge') surges++;
    effective++;
    readBonusScore(reader, points);
  }

  // (b) removals, then (c) their union
  for (let a = activationOf('removal'); a !== undefined; a = activationOf('removal')) {
    const t = reader.expect('SpecialTargeted', `SpecialTargeted for bar ${a.blockId}`);
    if (t === undefined) continue;
    const p = t.payload;
    if (p.blockId !== a.blockId || p.kind !== a.kind || p.depth !== d || p.waveIndex !== k) {
      reader.fail('SpecialTargeted must match its activation');
    }
    if (a.kind === 'prism') {
      if (p.targetBarIds.length > prismCap) {
        reader.fail(`Prism may target at most ${prismCap} bars here`);
      }
      // V-7: the reported cap is the depth's cap (area.shape is checked per kind)
      if (p.area.shape === 'style' && p.area.cap !== prismCap) {
        reader.fail(`Prism area.cap must be ${prismCap} here`);
      }
    }
    for (const id of p.targetBarIds) {
      const by = credit.get(id);
      if (by === undefined || a.blockId < by) credit.set(id, a.blockId);
    }
    if (p.targetBarIds.length === 0) {
      const f = reader.expect('SpecialFizzled', 'SpecialFizzled(NO_TARGET)');
      if (f !== undefined) {
        if (f.payload.reason !== 'NO_TARGET') {
          reader.fail('an empty target list must fizzle NO_TARGET');
        }
        checkCompanion(reader, 'SpecialFizzled', f.payload, a, d, k);
      }
    } else effective++;
  }
  const next: Activation[] = [];
  if (credit.size > 0) {
    const r = reader.expect('BarsRemovedByEffect', 'BarsRemovedByEffect for the depth');
    if (r !== undefined) {
      const want = [...credit.entries()].sort((x, y) => x[0] - y[0]);
      const ok =
        r.payload.depth === d &&
        r.payload.waveIndex === k &&
        r.payload.removals.length === want.length &&
        r.payload.removals.every(
          (x, n) => x.blockId === want[n]?.[0] && x.byBlockId === want[n]?.[1],
        );
      if (!ok)
        reader.fail('removals must be the union of the targets, credited to the lowest source');
      for (const x of r.payload.removals) {
        if (x.special !== undefined) {
          next.push({ blockId: x.blockId, kind: x.special, byBlockId: x.byBlockId });
        }
      }
    }
  } else if (reader.peek()?.type === 'BarsRemovedByEffect') {
    reader.expect('BarsRemovedByEffect', 'BarsRemovedByEffect');
    reader.fail('BarsRemovedByEffect without targets');
  }

  // (d) magnets
  for (let a = activationOf('magnet'); a !== undefined; a = activationOf('magnet')) {
    const e = reader.peek();
    if (e?.type === 'BarsPulled') {
      reader.expect('BarsPulled', 'BarsPulled');
      checkCompanion(reader, 'BarsPulled', e.payload, a, d, k);
      effective++;
    } else {
      const f = reader.expect('SpecialFizzled', 'BarsPulled or SpecialFizzled(NO_TARGET)');
      if (f !== undefined) {
        if (f.payload.reason !== 'NO_TARGET') {
          reader.fail('a Magnet without moves must fizzle NO_TARGET');
        }
        checkCompanion(reader, 'SpecialFizzled', f.payload, a, d, k);
      }
    }
  }

  const byId = (x: Activation, y: Activation) => x.blockId - y.blockId;
  if (!sameActivations([...seen].sort(byId), [...expected].sort(byId))) {
    reader.fail(
      d === 1
        ? "depth-1 activations must equal the wave's cleared specials"
        : 'depth-2 activations must equal the depth-1 removals that carry a special',
    );
  }
  return { effective, surges, next };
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

const REVIVE_GRAMMAR =
  'revive: expected TurnStarted, RunRevived, SpecialFizzled(REVIVE)*, PreviewLocked, optionally DeadlockDetected';

/** A Revive command's events (CR-005 §2.3). */
function reviveImpl(value: unknown): ValidationResult<readonly GameEvent[]> {
  if (!isList(value) || value.length === 0) {
    return { ok: false, issues: ['revive: expected non-empty array'] };
  }
  const issues: Issues = [];
  value.forEach((e: unknown, i) => {
    const r = eventImpl(e);
    if (!r.ok) issues.push(...r.issues.map((m) => `events[${i}]: ${m}`));
  });
  if (issues.length > 0) return done(value, issues);
  const events = value as [GameEvent, ...GameEvent[]];
  const turn = events[0].turn;
  events.forEach((e, i) => {
    check(e.turn === turn, `events[${i}]: turn must be ${turn}`, issues);
    check(e.sequence === i, `events[${i}]: sequence must be ${i}`, issues);
  });
  const shape = events
    .map((e) =>
      e.type === 'SpecialFizzled' ? (e.payload.reason === 'REVIVE' ? 'F' : 'X') : e.type,
    )
    .join(',');
  check(
    /^TurnStarted,RunRevived(,F)*,PreviewLocked(,DeadlockDetected)?$/.test(shape),
    REVIVE_GRAMMAR,
    issues,
  );
  const [first, second] = events;
  if (first.type === 'TurnStarted') {
    check(first.payload.turnNumber === turn, 'TurnStarted.turnNumber must equal the turn', issues);
  }
  if (second?.type === 'RunRevived') {
    const removed = second.payload.removedBarIds;
    const fizzled: number[] = [];
    events.forEach((e, i) => {
      if (e.type !== 'SpecialFizzled' || e.payload.reason !== 'REVIVE') return;
      fizzled.push(e.payload.blockId);
      check(
        removed.includes(e.payload.blockId),
        `events[${i}]: a REVIVE fizzle must reference a bar removed by RunRevived`,
        issues,
      );
    });
    check(
      isAscending(fizzled, 1, Number.MAX_SAFE_INTEGER, false),
      'REVIVE fizzles must be in id order',
      issues,
    );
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
    case 'SpecialTargeted':
      return e.payload.targetBarIds;
    case 'BarsRemovedByEffect':
      return e.payload.removals.map((r) => r.blockId);
    case 'BarsPulled':
      return e.payload.moves.map((m) => m.blockId);
    case 'BountiesAged':
      return e.payload.bars.map((b) => b.blockId);
    case 'GuardianSpent':
    case 'RunRevived':
      return e.payload.removedBarIds;
    default:
      return [];
  }
}

/** Bars an event removes from the board (F-02 / V-8). */
function removedIds(e: GameEvent): readonly number[] {
  switch (e.type) {
    case 'RowsCleared':
      return e.payload.removedBarIds;
    case 'BarsRemovedByEffect':
      return e.payload.removals.map((r) => r.blockId);
    case 'GuardianSpent':
    case 'RunRevived':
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
    for (const id of removedIds(e)) removed.add(id);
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
      checkWaveScore(events, i, e.payload, rowsSoFar, wave, issues);
      rowsSoFar += e.payload.rowIndices.length; // events were validated before the counters run
    } else if (e.type === 'ScoreChanged') {
      const previous = events[i - 1]?.type;
      check(
        previous === 'RowsCleared' || previous === 'BonusAwarded',
        `events[${i}]: ScoreChanged must directly follow RowsCleared or BonusAwarded`,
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
    const isRevive = isRecord(step.command) && step.command.type === 'Revive';
    const events = isNewRun
      ? runStartImpl(step.events)
      : isRevive
        ? reviveImpl(step.events)
        : transcriptImpl(step.events);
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
export const validateReviveTranscript = guarded('revive', reviveImpl);
export const validateFixture = guarded('fixture', fixtureImpl);
