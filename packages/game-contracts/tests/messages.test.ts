import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  REJECTION_PRECEDENCE,
  rejectionStatus,
  validateCommand,
  validateEvent,
  validateTranscript,
  type RejectionReason,
} from '../src/index';
import { clone, r12Events } from './helpers';

type Json = ReturnType<typeof JSON.parse>;

const issues = (result: { ok: boolean; issues?: readonly string[] }) =>
  (result.ok ? [] : [...(result.issues ?? [])]).join('\n');

describe('validateCommand', () => {
  const submit = { type: 'SubmitMove', runId: 'r', expectedTurn: 0, blockId: 2, targetX: 4 };
  const advance = { type: 'AdvanceRow', runId: 'r', expectedTurn: 3 };
  const newRun = {
    type: 'NewRun',
    runId: 'r',
    seed: 0,
    rulesVersion: '2.2',
    balanceVersion: '2.2',
    unlockBaseRows: 0,
  };

  it.each([submit, advance, newRun])('accepts %o', (command) => {
    expect(validateCommand(command)).toEqual({ ok: true, value: command });
  });

  it('treats an out-of-range targetX as well-formed (it is an OUT_OF_BOUNDS rejection, not malformed)', () => {
    expect(validateCommand({ ...submit, targetX: -3 }).ok).toBe(true);
  });

  const cases: [string, Json, string][] = [
    ['non-object', 'SubmitMove', 'command: expected object'],
    ['unknown type', { type: 'Undo' }, 'command.type'],
    ['missing type', {}, 'command.type'],
    ['runId', { ...submit, runId: '' }, 'command.runId'],
    ['expectedTurn', { ...submit, expectedTurn: -1 }, 'command.expectedTurn'],
    ['blockId', { ...submit, blockId: 0 }, 'command.blockId'],
    ['targetX fraction', { ...submit, targetX: 1.5 }, 'command.targetX'],
    ['extra field', { ...submit, force: true }, 'command: unexpected field "force"'],
    ['advance expectedTurn', { ...advance, expectedTurn: 'x' }, 'command.expectedTurn'],
    ['seed', { ...newRun, seed: 2 ** 32 }, 'command.seed'],
    ['rulesVersion', { ...newRun, rulesVersion: '' }, 'command.rulesVersion'],
    ['balanceVersion', { ...newRun, balanceVersion: null }, 'command.balanceVersion'],
  ];
  it.each(cases)('rejects %s', (_, command, expected) => {
    expect(issues(validateCommand(command))).toContain(expected);
  });
});

describe('rejection precedence and status', () => {
  it('lists every reason exactly once, in documented order', () => {
    expect(REJECTION_PRECEDENCE).toEqual([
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
    ]);
  });

  it('maps reasons to MoveResult status', () => {
    const statuses = Object.fromEntries(
      REJECTION_PRECEDENCE.map((r: RejectionReason) => [r, rejectionStatus(r)]),
    );
    expect(statuses).toEqual({
      MALFORMED_COMMAND: 'invalid',
      UNSUPPORTED_VERSION: 'version_mismatch',
      WRONG_RUN: 'invalid',
      STALE_TURN: 'invalid',
      GAME_OVER: 'invalid',
      UNKNOWN_BLOCK: 'invalid',
      NO_OP: 'no_op',
      OUT_OF_BOUNDS: 'invalid',
      PATH_BLOCKED: 'invalid',
      NOT_DEADLOCKED: 'invalid',
      NOT_GAME_OVER: 'invalid',
      ALREADY_REVIVED: 'invalid',
    });
  });
});

describe('validateEvent', () => {
  it('accepts every event in the R12 sample transcript', () => {
    for (const event of r12Events()) expect(validateEvent(event).ok).toBe(true);
  });

  it.each([
    { type: 'RowAdvanced', turn: 2, sequence: 1, payload: { previewId: 3 } },
    { type: 'LevelChanged', turn: 2, sequence: 5, payload: { fromLevel: 1, toLevel: 3 } },
    { type: 'DeadlockDetected', turn: 2, sequence: 6, payload: {} },
    { type: 'DeadlockCleared', turn: 2, sequence: 6, payload: {} },
    { type: 'GameEnded', turn: 2, sequence: 6, payload: { reason: 'TOP_ROW_OCCUPIED' } },
    {
      type: 'BoardShiftedUp',
      turn: 2,
      sequence: 4,
      payload: { barIds: [3, 8], fromRows: [9, 5], toRows: [8, 4] },
    },
  ])('accepts $type', (event) => {
    expect(validateEvent(event)).toEqual({ ok: true, value: event });
  });

  const base = (type: string, payload: Json) => ({ type, turn: 1, sequence: 2, payload });
  const cases: [string, Json, string][] = [
    ['non-object', 3, 'event: expected object'],
    ['unknown type', base('Exploded', {}), 'event.type'],
    ['turn', { ...base('DeadlockDetected', {}), turn: -1 }, 'event.turn'],
    ['sequence', { ...base('DeadlockDetected', {}), sequence: 0.5 }, 'event.sequence'],
    ['payload not object', base('DeadlockDetected', []), 'event.payload: expected object'],
    ['envelope extra', { ...base('DeadlockDetected', {}), id: 1 }, 'event: unexpected field "id"'],
    ['payload extra', base('DeadlockDetected', { x: 1 }), 'payload: unexpected field "x"'],
    ['TurnStarted', base('TurnStarted', { turnNumber: 0 }), 'payload.turnNumber'],
    [
      'MoveCommitted same x',
      base('MoveCommitted', { blockId: 1, fromX: 2, toX: 2 }),
      'fromX and toX must differ',
    ],
    [
      'MoveCommitted x range',
      base('MoveCommitted', { blockId: 1, fromX: 8, toX: 2 }),
      'payload.fromX',
    ],
    [
      'MoveCommitted blockId',
      base('MoveCommitted', { blockId: 0, fromX: 1, toX: 2 }),
      'payload.blockId',
    ],
    ['RowAdvanced', base('RowAdvanced', { previewId: 0 }), 'payload.previewId'],
    [
      'BarsFell tick',
      base('BarsFell', { tickNumber: 0, moves: [fall(1, 3)] }),
      'payload.tickNumber',
    ],
    [
      'BarsFell empty',
      base('BarsFell', { tickNumber: 1, moves: [] }),
      'payload.moves: expected non-empty array',
    ],
    [
      'BarsFell move object',
      base('BarsFell', { tickNumber: 1, moves: [7] }),
      'payload.moves[0]: expected object',
    ],
    [
      'BarsFell two rows',
      base('BarsFell', { tickNumber: 1, moves: [{ blockId: 1, fromY: 3, toY: 5 }] }),
      'toY must equal fromY + 1',
    ],
    [
      'BarsFell fromY',
      base('BarsFell', { tickNumber: 1, moves: [{ blockId: 1, fromY: 9, toY: 10 }] }),
      'payload.moves[0].fromY',
    ],
    [
      'BarsFell order',
      base('BarsFell', { tickNumber: 1, moves: [fall(5, 1), fall(2, 1)] }),
      'strictly ascending',
    ],
    ['RowsCleared wave', base('RowsCleared', cleared({ waveIndex: 0 })), 'payload.waveIndex'],
    [
      'RowsCleared rows order',
      base('RowsCleared', cleared({ rowIndices: [9, 8] })),
      'payload.rowIndices',
    ],
    [
      'RowsCleared rows empty',
      base('RowsCleared', cleared({ rowIndices: [] })),
      'payload.rowIndices',
    ],
    [
      'RowsCleared row range',
      base('RowsCleared', cleared({ rowIndices: [10] })),
      'payload.rowIndices',
    ],
    [
      'RowsCleared ids',
      base('RowsCleared', cleared({ removedBarIds: [2, 2] })),
      'payload.removedBarIds',
    ],
    [
      'RowsCleared points',
      base('RowsCleared', cleared({ pointsAwarded: -1 })),
      'payload.pointsAwarded',
    ],
    [
      'ScoreChanged sum',
      base('ScoreChanged', { from: 0, to: 150, delta: 100 }),
      'to must equal from + delta',
    ],
    ['ScoreChanged type', base('ScoreChanged', { from: '0', to: 100, delta: 100 }), 'payload.from'],
    [
      'LevelChanged order',
      base('LevelChanged', { fromLevel: 2, toLevel: 2 }),
      'toLevel must exceed fromLevel',
    ],
    ['LevelChanged value', base('LevelChanged', { fromLevel: 0, toLevel: 2 }), 'payload.fromLevel'],
    [
      'BoardShiftedUp lengths',
      base('BoardShiftedUp', { barIds: [1], fromRows: [], toRows: [] }),
      'same length',
    ],
    [
      'BoardShiftedUp delta',
      base('BoardShiftedUp', { barIds: [1], fromRows: [5], toRows: [5] }),
      'toRows[i] must equal fromRows[i] - 1',
    ],
    [
      'BoardShiftedUp row range',
      base('BoardShiftedUp', { barIds: [1], fromRows: [0], toRows: [-1] }),
      'payload.fromRows',
    ],
    [
      'BoardShiftedUp not arrays',
      base('BoardShiftedUp', { barIds: null, fromRows: [5], toRows: [4] }),
      'payload.barIds',
    ],
    [
      'BoardShiftedUp ids',
      base('BoardShiftedUp', { barIds: [3, 1], fromRows: [5, 5], toRows: [4, 4] }),
      'payload.barIds',
    ],
    [
      'RowInserted row',
      base('RowInserted', { previewId: 1, bars: [{ id: 5, x: 0, y: 8, length: 1, styleId: 0 }] }),
      'must be on row 9',
    ],
    [
      'RowInserted bars',
      base('RowInserted', { previewId: 1, bars: [5] }),
      'payload.bars[0]: expected object',
    ],
    [
      'RowInserted empty',
      base('RowInserted', { previewId: 1, bars: [] }),
      'payload.bars: expected non-empty array',
    ],
    [
      'RowInserted order',
      base('RowInserted', { previewId: 1, bars: [insert(6, 0), insert(5, 2)] }),
      'ascending',
    ],
    [
      'RowInserted overlap',
      base('RowInserted', { previewId: 1, bars: [insert(5, 0, 3), insert(6, 2)] }),
      'ascending',
    ],
    [
      'PreviewLocked id mismatch',
      base('PreviewLocked', {
        previewId: 2,
        rowDefinition: { previewId: 3, bars: [segment(0, 2), segment(3, 4)] },
      }),
      'must match',
    ],
    [
      'PreviewLocked bad row',
      base('PreviewLocked', { previewId: 2, rowDefinition: { previewId: 2, bars: [] } }),
      'payload.rowDefinition',
    ],
    ['GameEnded reason', base('GameEnded', { reason: 'BOARD_FULL' }), 'payload.reason'],
  ];
  it.each(cases)('rejects %s', (_, event, expected) => {
    expect(issues(validateEvent(event))).toContain(expected);
  });

  it('never throws on arbitrary input (property)', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(() => validateEvent(value)).not.toThrow();
        expect(() => validateCommand(value)).not.toThrow();
      }),
    );
  });
});

describe('validateTranscript (accepted-turn event grammar, 02 R09)', () => {
  it('accepts the R12 sample transcript', () => {
    expect(validateTranscript(r12Events()).ok).toBe(true);
  });

  it('accepts an Advance Row turn that ends with DeadlockCleared', () => {
    const events = [
      ev('TurnStarted', { turnNumber: 4 }),
      ev('RowAdvanced', { previewId: 4 }),
      ev('BoardShiftedUp', { barIds: [], fromRows: [], toRows: [] }),
      ev('RowInserted', { previewId: 4, bars: [insert(9, 0, 1), insert(10, 2, 4)] }),
      ev('PreviewLocked', {
        previewId: 5,
        rowDefinition: { previewId: 5, bars: [segment(0, 2), segment(3, 4)] },
      }),
      ev('DeadlockCleared', {}),
    ];
    expect(issues(validateTranscript(numbered(events, 4)))).toBe('');
  });

  it('accepts a terminal turn with falls and multiple waves', () => {
    const events = [
      ev('TurnStarted', { turnNumber: 4 }),
      ev('MoveCommitted', { blockId: 2, fromX: 0, toX: 1 }),
      ev('BarsFell', { tickNumber: 1, moves: [fall(3, 2)] }),
      ev('BoardShiftedUp', { barIds: [2, 3], fromRows: [9, 9], toRows: [8, 8] }),
      ev('RowInserted', { previewId: 4, bars: [insert(9, 0, 2), insert(10, 3, 4)] }),
      ev('BarsFell', { tickNumber: 2, moves: [fall(2, 8)] }),
      ev('RowsCleared', cleared({ waveIndex: 1 })),
      ev('ScoreChanged', { from: 900, to: 908, delta: 8 }),
      ev('BarsFell', { tickNumber: 3, moves: [fall(3, 8)] }),
      ev(
        'RowsCleared',
        cleared({ waveIndex: 2, removedBarIds: [3], pointsAwarded: 24, specials: [] }),
      ),
      ev('ScoreChanged', { from: 908, to: 932, delta: 24 }),
      ev('LevelChanged', { fromLevel: 1, toLevel: 2 }),
      ev('GameEnded', { reason: 'TOP_ROW_OCCUPIED' }),
    ];
    expect(issues(validateTranscript(numbered(events, 4)))).toBe('');
  });

  const cases: [string, (e: Json[]) => Json, string][] = [
    ['non-array', () => ({}), 'transcript: expected non-empty array'],
    ['empty', () => [], 'transcript: expected non-empty array'],
    ['invalid event', (e) => ((e[2].payload.tickNumber = 0), e), 'events[2]'],
    ['mixed turns', (e) => ((e[3].turn = 2), e), 'events[3]: turn must be 1'],
    ['sequence gap', (e) => ((e[3].sequence = 9), e), 'events[3]: sequence must be 3'],
    ['first not TurnStarted', (e) => e.slice(1), 'events[0] must be TurnStarted'],
    [
      'turnNumber mismatch',
      (e) => ((e[0].payload.turnNumber = 2), e),
      'TurnStarted.turnNumber must equal the turn',
    ],
    ['second event', (e) => (e.splice(1, 1), e), 'events[1] must be MoveCommitted or RowAdvanced'],
    [
      'no insertion',
      (e) => e.filter((x: Json) => x.type !== 'RowInserted'),
      'exactly one BoardShiftedUp followed by RowInserted',
    ],
    [
      'shift not followed by insert',
      (e) => (e.splice(6, 0, e.splice(5, 1)[0]), e),
      'exactly one BoardShiftedUp followed by RowInserted',
    ],
    ['wave numbering', (e) => ((e[3].payload.waveIndex = 2), e), 'waveIndex must be 1'],
    ['tick numbering', (e) => ((e[2].payload.tickNumber = 3), e), 'tickNumber must be 1'],
    [
      'clear without score',
      (e) => (e.splice(4, 1), e),
      'RowsCleared must be followed by its ScoreChanged',
    ],
    [
      'score delta mismatch',
      (e) => ((e[4].payload.delta = 50), (e[4].payload.to = 50), e),
      'ScoreChanged.delta must equal',
    ],
    [
      'orphan score',
      (e) => (e.splice(5, 0, clone(e[4])), e),
      'ScoreChanged must directly follow RowsCleared',
    ],
    ['no ending', (e) => e.slice(0, 7), 'must end with GameEnded, or PreviewLocked'],
    [
      'preview then game over',
      (e) => (e.push(ev('GameEnded', { reason: 'TOP_ROW_OCCUPIED' })), e),
      'must end with GameEnded, or PreviewLocked',
    ],
    [
      'event after ending',
      (e) => (e.push(ev('DeadlockDetected', {}), ev('DeadlockDetected', {})), e),
      'must end with GameEnded, or PreviewLocked',
    ],
    [
      'DeadlockCleared after a slide',
      (e) => (e.push(ev('DeadlockCleared', {})), e),
      'DeadlockCleared is only valid after RowAdvanced',
    ],
    [
      'falls before insertion on Advance',
      (e) => ((e[1] = ev('RowAdvanced', { previewId: 1 })), e),
      'no pre-insertion BarsFell, RowsCleared or ScoreChanged after RowAdvanced',
    ],
    [
      'stray event in body',
      (e) => (e.splice(2, 0, ev('MoveCommitted', { blockId: 1, fromX: 0, toX: 1 })), e),
      'events[2]: MoveCommitted is not allowed here',
    ],
    [
      'two level changes',
      (e) => (
        e.splice(
          7,
          0,
          ev('LevelChanged', { fromLevel: 1, toLevel: 2 }),
          ev('LevelChanged', { fromLevel: 2, toLevel: 3 }),
        ),
        e
      ),
      'must end with GameEnded, or PreviewLocked',
    ],
  ];
  it.each(cases)('rejects %s', (_, mutate, expected) => {
    const events = mutate(r12Events());
    expect(
      issues(validateTranscript(Array.isArray(events) ? numbered(events, 1) : events)),
    ).toContain(expected);
  });

  it('reports sequence and turn errors without renumbering', () => {
    const events = r12Events();
    events[3].sequence = 9;
    expect(issues(validateTranscript(events))).toContain('events[3]: sequence must be 3');
  });
});

function ev(type: string, payload: Json): Json {
  return { type, turn: 0, sequence: 0, payload };
}

/** Renumber turn/sequence, except where a case deliberately breaks them. */
function numbered(events: Json[], turn: number): Json[] {
  return events.map((e, i) => {
    const broken = e.turn !== 0 && e.turn !== turn;
    const brokenSeq = e.sequence === 9;
    return { ...e, turn: broken ? e.turn : turn, sequence: brokenSeq ? 9 : i };
  });
}

function fall(blockId: number, fromY: number): Json {
  return { blockId, fromY, toY: fromY + 1 };
}

function cleared(overrides: Json): Json {
  return {
    waveIndex: 1,
    rowIndices: [9],
    removedBarIds: [1, 2],
    pointsAwarded: 8,
    specials: [],
    ...overrides,
  };
}

function insert(id: number, x: number, length = 1): Json {
  return { id, x, y: 9, length, styleId: 0 };
}

function segment(x: number, length: number): Json {
  return { x, length, styleId: 0 };
}
