/**
 * Turn transcripts and replays: mandatory scoring (contract 1.0.0, ADR-0017; it replaced
 * the Gate 2 factual transcripts of ADR-0013), F-01/F-02/F-04 checks and replay fixtures.
 */
import { describe, expect, it } from 'vitest';
import { validateFixture, validateTranscript } from '../src/index';
import { clone, readyState } from './helpers';

type Json = ReturnType<typeof JSON.parse>;
const issues = (r: { ok: boolean; issues?: readonly string[] }) =>
  (r.ok ? [] : [...(r.issues ?? [])]).join('\n');
const ev = (type: string, payload: Json) => ({ type, turn: 1, sequence: 0, payload });
const numbered = (events: Json[]) => events.map((e, i) => ({ ...e, turn: 1, sequence: i }));

/** The R12 turn (hand-derived from 02 R12): B moves, D falls, row 9 clears for 100. */
const r12Turn = (): Json[] =>
  numbered([
    ev('TurnStarted', { turnNumber: 1 }),
    ev('MoveCommitted', { blockId: 2, fromX: 2, toX: 4 }),
    ev('BarsFell', { tickNumber: 1, moves: [{ blockId: 4, fromY: 8, toY: 9 }] }),
    ev('RowsCleared', {
      waveIndex: 1,
      rowIndices: [9],
      removedBarIds: [1, 2, 3, 4],
      pointsAwarded: 8,
      specials: [],
    }),
    ev('ScoreChanged', { from: 0, to: 8, delta: 8 }),
    ev('BoardShiftedUp', { barIds: [], fromRows: [], toRows: [] }),
    ev('RowInserted', {
      previewId: 1,
      bars: [
        { id: 5, x: 0, y: 9, length: 1, styleId: 4 },
        { id: 6, x: 2, y: 9, length: 3, styleId: 0 },
        { id: 7, x: 6, y: 9, length: 2, styleId: 1 },
      ],
    }),
    ev('PreviewLocked', {
      previewId: 2,
      rowDefinition: {
        previewId: 2,
        bars: [
          { x: 0, length: 2, styleId: 2 },
          { x: 3, length: 4, styleId: 3 },
        ],
      },
    }),
  ]);

describe('scoring is mandatory (02 R07; contract 1.0.0)', () => {
  it('accepts the scored R12 turn', () => {
    expect(issues(validateTranscript(r12Turn()))).toBe('');
  });

  it('rejects a wave without pointsAwarded', () => {
    const e = r12Turn();
    delete e[3].payload.pointsAwarded;
    expect(issues(validateTranscript(e))).toContain('missing field "pointsAwarded"');
  });

  it('rejects a wave without its ScoreChanged', () => {
    const e = r12Turn();
    e.splice(4, 1);
    expect(issues(validateTranscript(numbered(e)))).toContain(
      'RowsCleared must be followed by its ScoreChanged',
    );
  });
});

describe('F-01: every wave needs a gravity tick since the action, the insertion or the previous wave (02 R03, R05)', () => {
  it('rejects a clear directly after the slide (a fabricated slide-only clear)', () => {
    const e = r12Turn();
    e.splice(2, 1); // drop the BarsFell
    expect(issues(validateTranscript(numbered(e)))).toContain(
      'RowsCleared without a BarsFell since the last action, insertion or wave',
    );
  });

  it('rejects a second wave with no fall in between', () => {
    const e = r12Turn();
    e.splice(
      5,
      0,
      ev('RowsCleared', {
        waveIndex: 2,
        rowIndices: [8],
        removedBarIds: [9],
        pointsAwarded: 24,
        specials: [],
      }),
      ev('ScoreChanged', { from: 8, to: 32, delta: 24 }),
    );
    expect(issues(validateTranscript(numbered(e)))).toContain(
      'RowsCleared without a BarsFell since the last action, insertion or wave',
    );
  });

  it('rejects a wave right after insertion with no fall', () => {
    const e = r12Turn();
    e.splice(
      7,
      0,
      ev('RowsCleared', {
        waveIndex: 2,
        rowIndices: [9],
        removedBarIds: [5, 6, 7],
        pointsAwarded: 24,
        specials: [],
      }),
      ev('ScoreChanged', { from: 8, to: 32, delta: 24 }),
    );
    expect(issues(validateTranscript(numbered(e)))).toContain(
      'RowsCleared without a BarsFell since the last action, insertion or wave',
    );
  });
});

describe('F-02: bar identity across the turn (02 R01, R11)', () => {
  it('inserted bars must have ids above every id seen earlier in the turn', () => {
    const e = r12Turn();
    e[6].payload.bars[0].id = 4;
    expect(issues(validateTranscript(e))).toContain('RowInserted ids must be new');
  });

  it('a removed bar cannot be shifted or fall afterwards', () => {
    const shifted = r12Turn();
    shifted[5].payload = { barIds: [3], fromRows: [9], toRows: [8] };
    expect(issues(validateTranscript(shifted))).toContain('bar 3 was already removed');

    const fell = r12Turn();
    fell.splice(5, 0, ev('BarsFell', { tickNumber: 2, moves: [{ blockId: 1, fromY: 8, toY: 9 }] }));
    expect(issues(validateTranscript(numbered(fell)))).toContain('bar 1 was already removed');
  });
});

describe('F-04: the new preview id is the inserted preview id + 1', () => {
  it.each([3, 1])('rejects PreviewLocked id %i after inserting preview 1', (id) => {
    const e = r12Turn();
    e[7].payload.previewId = id;
    e[7].payload.rowDefinition.previewId = id;
    expect(issues(validateTranscript(e))).toContain(
      'PreviewLocked.previewId must equal RowInserted.previewId + 1',
    );
  });
});

describe('replay fixtures', () => {
  const finalState = () => {
    const s = readyState();
    s.turnNumber = 1;
    s.score = 8;
    s.rowsClearedTotal = 1;
    s.bars = [
      { id: 5, x: 0, y: 9, length: 1, styleId: 4 },
      { id: 6, x: 2, y: 9, length: 3, styleId: 0 },
      { id: 7, x: 6, y: 9, length: 2, styleId: 1 },
    ];
    s.nextRow = {
      previewId: 2,
      bars: [
        { x: 0, length: 2, styleId: 2 },
        { x: 3, length: 4, styleId: 3 },
      ],
    };
    s.nextBarId = 8;
    s.nextPreviewId = 3;
    return s;
  };
  const replay = (): Json => ({
    fixtureId: 'replay.sample',
    contractsVersion: '3.0.0',
    kind: 'replay',
    normative: false,
    specRefs: ['02 R12'],
    description: 'sample',
    notes: '',
    data: {
      previewSource: 'fixture',
      initialState: readyState(),
      previews: [
        [
          { x: 0, length: 2, styleId: 2 },
          { x: 3, length: 4, styleId: 3 },
        ],
      ],
      steps: [
        {
          command: {
            type: 'SubmitMove',
            runId: 'fixture-r12',
            expectedTurn: 0,
            blockId: 2,
            targetX: 4,
          },
          status: 'accepted',
          events: r12Turn(),
          stateChecksum: '0123abcd',
        },
        {
          command: {
            type: 'SubmitMove',
            runId: 'fixture-r12',
            expectedTurn: 0,
            blockId: 5,
            targetX: 1,
          },
          status: 'invalid',
          events: [],
          stateChecksum: '0123abcd',
        },
      ],
      finalState: finalState(),
    },
  });

  it('accepts a well-formed replay', () => {
    expect(issues(validateFixture(replay()))).toBe('');
  });

  const cases: [string, (r: Json) => void, string][] = [
    ['data not object', (r) => (r.data = []), 'fixture.data: expected object'],
    ['extra field', (r) => (r.data.extra = 1), 'fixture.data: unexpected field "extra"'],
    [
      'initial state',
      (r) => (r.data.initialState.turnNumber = -1),
      'fixture.data: initialState: turnNumber',
    ],
    ['final state', (r) => (r.data.finalState.level = 9), 'fixture.data: finalState: level'],
    ['previews not array', (r) => (r.data.previews = {}), 'fixture.data: previews: expected array'],
    [
      'bad preview',
      (r) => (r.data.previews[0] = []),
      'fixture.data: previews[0]: must have 1-3 empty cells',
    ],
    ['steps empty', (r) => (r.data.steps = []), 'fixture.data: steps: expected non-empty array'],
    ['step not object', (r) => (r.data.steps[0] = 1), 'fixture.data: steps[0]: expected object'],
    ['step extra', (r) => (r.data.steps[0].x = 1), 'fixture.data: steps[0]: unexpected field "x"'],
    [
      'bad command',
      (r) => (r.data.steps[0].command.targetX = 'x'),
      'fixture.data: steps[0]: command.targetX',
    ],
    ['bad status', (r) => (r.data.steps[0].status = 'ok'), 'fixture.data: steps[0].status'],
    [
      'accepted without events',
      (r) => (r.data.steps[0].events = []),
      'fixture.data: steps[0]: transcript',
    ],
    [
      'rejected with events',
      (r) => (r.data.steps[1].events = r12Turn()),
      'fixture.data: steps[1].events: must be empty',
    ],
    [
      'events not array',
      (r) => (r.data.steps[1].events = null),
      'fixture.data: steps[1].events: must be empty',
    ],
  ];
  it.each(cases)('rejects %s', (_, mutate, expected) => {
    const r = clone(replay());
    mutate(r);
    expect(issues(validateFixture(r))).toContain(expected);
  });
});
