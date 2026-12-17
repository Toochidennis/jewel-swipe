/**
 * Gate 2 committed turn (02 R03–R09; spec 11 CLR-02, CLR-04, INS-01..05; ADR-0010, ADR-0013).
 * Every expected value below is derived by hand from the canon, not recorded from the engine.
 */
import {
  canonicalJson,
  validateGameState,
  validateTranscript,
  type GameEvent,
  type GameState,
  type RowSegment,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import {
  createEngine,
  EngineStateError,
  fixturePreviewSource,
  PreviewSourceError,
  type PreviewSource,
} from '../src/index';
import { advance, deepFreeze, r12State, stateWith, submit, type BarSpec } from './helpers';

const seg = (x: number, length: 1 | 2 | 3 | 4, styleId = 0): RowSegment => ({ x, length, styleId });
/** Preview id 2 (the first preview requested by a turn from the fixture states below). */
const NEXT: RowSegment[] = [seg(0, 2, 2), seg(3, 4, 3)];
const engine = createEngine(fixturePreviewSource([NEXT], 2));

/** [1, <hole>, 3, 4]: length 4, but index 1 is missing. */
function sparseWords(): number[] {
  const words = [1, 2, 3, 4];
  Reflect.deleteProperty(words, 1);
  return words;
}

const summary = (events: readonly GameEvent[]) => events.map((e) => [e.type, e.payload]);
const column: BarSpec[] = [9, 8, 7, 6, 5, 4, 3, 2, 1].map((y) => [0, y, 1]);

/** Asserts the canonical post-conditions every accepted turn must satisfy. */
function expectValidTurn(before: GameState, after: GameState, events: readonly GameEvent[]) {
  expect(validateGameState(after)).toMatchObject({ ok: true });
  expect(validateTranscript(events)).toMatchObject({ ok: true });
  expect(after.turnNumber).toBe(before.turnNumber + 1);
  expect(events.filter((e) => e.type === 'RowInserted')).toHaveLength(1);
  // Scoring and progression (02 R07, 03 A/B): every wave scores, level follows the row total
  const waves = events.flatMap((e) => (e.type === 'RowsCleared' ? [e.payload] : []));
  const points = waves.reduce((n, w) => n + (w.pointsAwarded ?? 0), 0);
  const rows = waves.reduce((n, w) => n + w.rowIndices.length, 0);
  expect(after.score).toBe(before.score + points);
  expect(after.rowsClearedTotal).toBe(before.rowsClearedTotal + rows);
  expect(after.level).toBe(1 + Math.floor(after.rowsClearedTotal / 10));
}

describe('CLR-02 / R12: the constructed drop-fill example', () => {
  it('B slides 2→4, D falls into the gap, row 9 clears as wave 1, then the preview inserts', () => {
    const before = deepFreeze(r12State());
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(result.status).toBe('accepted');
    expect(summary(result.events)).toEqual([
      ['TurnStarted', { turnNumber: 1 }],
      ['MoveCommitted', { blockId: 2, fromX: 2, toX: 4 }],
      ['BarsFell', { tickNumber: 1, moves: [{ blockId: 4, fromY: 8, toY: 9 }] }],
      [
        'RowsCleared',
        {
          waveIndex: 1,
          rowIndices: [9],
          removedBarIds: [1, 2, 3, 4],
          pointsAwarded: 8,
          specials: [],
        },
      ],
      ['ScoreChanged', { from: 0, to: 8, delta: 8 }],
      ['BoardShiftedUp', { barIds: [], fromRows: [], toRows: [] }],
      [
        'RowInserted',
        {
          previewId: 1,
          bars: [
            { id: 5, x: 0, y: 9, length: 1, styleId: 4 },
            { id: 6, x: 2, y: 9, length: 3, styleId: 0 },
            { id: 7, x: 6, y: 9, length: 2, styleId: 1 },
          ],
        },
      ],
      ['PreviewLocked', { previewId: 2, rowDefinition: { previewId: 2, bars: NEXT } }],
    ]);
    expect(result.state).toMatchObject({
      phase: 'READY',
      turnNumber: 1,
      nextRow: { previewId: 2, bars: NEXT },
      nextBarId: 8,
      nextPreviewId: 3,
      prngState: before.prngState,
    });
    expectValidTurn(before, result.state, result.events);
  });
});

describe('CLR-04 / INS-02: a pre-insertion wave, then an upper bar drops into the incoming gap', () => {
  it('waveIndex continues across the insertion; the empty result is a deadlock (ADR-0009)', () => {
    // R12 board plus E (id 5) at x6-7, y8, resting on C. Preview 1 leaves x6-7 empty.
    const base = r12State();
    const before = deepFreeze({
      ...base,
      bars: [...base.bars, { id: 5, x: 6, y: 8, length: 2, styleId: 0 }],
      nextBarId: 6,
      nextRow: { previewId: 1, bars: [seg(0, 2), seg(2, 4)] },
    } as GameState);
    expect(validateGameState(before)).toMatchObject({ ok: true });
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(summary(result.events)).toEqual([
      ['TurnStarted', { turnNumber: 1 }],
      ['MoveCommitted', { blockId: 2, fromX: 2, toX: 4 }],
      ['BarsFell', { tickNumber: 1, moves: [{ blockId: 4, fromY: 8, toY: 9 }] }],
      [
        'RowsCleared',
        {
          waveIndex: 1,
          rowIndices: [9],
          removedBarIds: [1, 2, 3, 4],
          pointsAwarded: 8,
          specials: [],
        },
      ],
      ['ScoreChanged', { from: 0, to: 8, delta: 8 }],
      ['BarsFell', { tickNumber: 2, moves: [{ blockId: 5, fromY: 8, toY: 9 }] }],
      ['BoardShiftedUp', { barIds: [5], fromRows: [9], toRows: [8] }],
      [
        'RowInserted',
        {
          previewId: 1,
          bars: [
            { id: 6, x: 0, y: 9, length: 2, styleId: 0 },
            { id: 7, x: 2, y: 9, length: 4, styleId: 0 },
          ],
        },
      ],
      ['BarsFell', { tickNumber: 3, moves: [{ blockId: 5, fromY: 8, toY: 9 }] }],
      // CR-003: the turn earns 8 × 2 rows × 2 waves = 32, so wave 2 adds 24
      [
        'RowsCleared',
        {
          waveIndex: 2,
          rowIndices: [9],
          removedBarIds: [5, 6, 7],
          pointsAwarded: 24,
          specials: [],
        },
      ],
      ['ScoreChanged', { from: 8, to: 32, delta: 24 }],
      ['PreviewLocked', { previewId: 2, rowDefinition: { previewId: 2, bars: NEXT } }],
      ['DeadlockDetected', {}],
    ]);
    expect(result.state.bars).toEqual([]);
    expectValidTurn(before, result.state, result.events);
  });
});

describe('INS-03: temporary top contact resolved by the turn survives', () => {
  it('the shifted column touches y=0, then falls into the incoming gap; the run continues', () => {
    // Column of 1-bars at x0, y9..1 (ids 1-9), bar M (id 10) at x5, y9.
    // Preview 1 fills x1..7, leaving only x0 empty.
    const before = deepFreeze(
      stateWith([...column, [5, 9, 1]], {
        nextRow: { previewId: 1, bars: [seg(1, 2), seg(3, 4), seg(7, 1)] },
      }),
    );
    expect(validateGameState(before)).toMatchObject({ ok: true });
    const result = engine.submitMove(before, submit(before, 10, 6));
    const shifted = result.events.find((e) => e.type === 'BoardShiftedUp');
    expect(shifted?.payload).toMatchObject({ toRows: [8, 7, 6, 5, 4, 3, 2, 1, 0, 8] });
    const waves = result.events.filter((e) => e.type === 'RowsCleared');
    expect(waves.map((w) => w.payload)).toEqual([
      {
        waveIndex: 1,
        rowIndices: [9],
        removedBarIds: [1, 11, 12, 13],
        pointsAwarded: 8,
        specials: [],
      },
    ]);
    // the column unzips one bar per tick (9 ticks), then drops again after the clear (8 ticks)
    expect(result.events.filter((e) => e.type === 'BarsFell')).toHaveLength(17);
    expect(result.state.phase).toBe('READY');
    expect(result.state.bars).toEqual([
      ...[2, 3, 4, 5, 6, 7, 8, 9].map((id) => ({ id, x: 0, y: 11 - id, length: 1, styleId: 0 })),
      { id: 10, x: 6, y: 9, length: 1, styleId: 0 },
    ]);
    expectValidTurn(before, result.state, result.events);
  });
});

describe('INS-04: top row still occupied after all clears ends the run', () => {
  it('GAME_OVER with TOP_ROW_OCCUPIED, the final board kept, no preview requested', () => {
    // Column at x0, y9..1 plus M (id 10) at x4; preview 1 supports the column (x0 filled).
    const before = deepFreeze(
      stateWith([...column, [4, 9, 1]], {
        nextRow: { previewId: 1, bars: [seg(0, 2), seg(3, 3), seg(7, 1)] },
      }),
    );
    const noPreviews = createEngine(fixturePreviewSource([], 2));
    const result = noPreviews.submitMove(before, submit(before, 10, 5));
    expect(result.events.map((e) => e.type)).toEqual([
      'TurnStarted',
      'MoveCommitted',
      'BoardShiftedUp',
      'RowInserted',
      'GameEnded',
    ]);
    expect(result.events[4]?.payload).toEqual({ reason: 'TOP_ROW_OCCUPIED' });
    expect(result.state).toMatchObject({
      phase: 'GAME_OVER',
      gameOverReason: 'TOP_ROW_OCCUPIED',
      nextRow: null,
      nextBarId: 14,
      nextPreviewId: 2,
    });
    expect(result.state.bars.some((b) => b.y === 0)).toBe(true);
    expectValidTurn(before, result.state, result.events);
    expect(noPreviews.submitMove(result.state, submit(result.state, 10, 6)).rejection?.reason).toBe(
      'GAME_OVER',
    );
  });
});

describe('INS-05: Advance Row on a true deadlock (02 R08)', () => {
  it('inserts the preview with no slide and no pre-insertion stage, then reports DeadlockCleared', () => {
    const before = deepFreeze(stateWith([]));
    const result = engine.advanceRow(before, advance(before));
    expect(summary(result.events)).toEqual([
      ['TurnStarted', { turnNumber: 1 }],
      ['RowAdvanced', { previewId: 1 }],
      ['BoardShiftedUp', { barIds: [], fromRows: [], toRows: [] }],
      [
        'RowInserted',
        {
          previewId: 1,
          bars: [
            { id: 1, x: 0, y: 9, length: 1, styleId: 4 },
            { id: 2, x: 2, y: 9, length: 3, styleId: 0 },
            { id: 3, x: 6, y: 9, length: 2, styleId: 1 },
          ],
        },
      ],
      ['PreviewLocked', { previewId: 2, rowDefinition: { previewId: 2, bars: NEXT } }],
      ['DeadlockCleared', {}],
    ]);
    expectValidTurn(before, result.state, result.events);
  });

  it('is rejected while a slide exists, with no state change', () => {
    const before = deepFreeze(r12State());
    const result = engine.advanceRow(before, advance(before));
    expect(result).toMatchObject({
      status: 'invalid',
      events: [],
      rejection: { reason: 'NOT_DEADLOCKED' },
    });
    expect(result.state).toBe(before);
  });
});

describe('rejected commands return the identical state and no events (02 R09 step 2, R10)', () => {
  it.each([
    ['NO_OP', 2, 2, 'no_op'],
    ['OUT_OF_BOUNDS', 2, 7, 'invalid'],
    ['PATH_BLOCKED', 1, 4, 'invalid'],
  ] as const)('%s', (reason, blockId, targetX, status) => {
    const before = deepFreeze(r12State());
    const result = engine.submitMove(before, submit(before, blockId, targetX));
    expect(result).toEqual({
      status,
      state: before,
      events: [],
      rejection: { reason, message: expect.any(String) },
    });
    expect(result.state).toBe(before);
  });

  it('a version mismatch reports version_mismatch', () => {
    const before = { ...r12State(), rulesVersion: '9.9' };
    expect(engine.submitMove(before, submit(before, 2, 4)).status).toBe('version_mismatch');
  });
});

describe('the preview source (ADR-0013)', () => {
  it('fails explicitly when the fixture sequence is exhausted, without returning a state', () => {
    const before = deepFreeze(r12State());
    const empty = createEngine(fixturePreviewSource([], 2));
    expect(() => empty.submitMove(before, submit(before, 2, 4))).toThrow(PreviewSourceError);
    expect(() => empty.submitMove(before, submit(before, 2, 4))).toThrow(
      /no fixture preview for preview id 2/,
    );
  });

  it('is keyed by preview id, so replays do not depend on call history', () => {
    const before = r12State();
    const source = fixturePreviewSource([NEXT], 2);
    const a = createEngine(source).submitMove(before, submit(before, 2, 4));
    const b = createEngine(source).submitMove(before, submit(before, 2, 4));
    expect(canonicalJson(b)).toBe(canonicalJson(a));
  });

  it('rejects a row that breaks the incoming-row grammar', () => {
    const before = r12State();
    const bad = createEngine(fixturePreviewSource([[seg(0, 4), seg(4, 4)]], 2));
    expect(() => bad.submitMove(before, submit(before, 2, 4))).toThrow(/must have 1-3 empty cells/);
  });

  it.each([
    ['too few words', { algorithm: 'sfc32', words: [1, 2, 3] }],
    ['wrong algorithm', { algorithm: 'mt', words: [1, 2, 3, 4] }],
    ['negative word', { algorithm: 'sfc32', words: [1, 2, 3, -1] }],
    ['word above uint32', { algorithm: 'sfc32', words: [1, 2, 3, 2 ** 32] }],
    ['fractional word', { algorithm: 'sfc32', words: [1, 2, 3, 1.5] }],
    ['words not an array', { algorithm: 'sfc32', words: 'abcd' }],
    ['sparse words (Codex G2-01)', { algorithm: 'sfc32', words: sparseWords() }],
    ['null', null],
    ['not an object', 'sfc32'],
  ])('rejects an invalid PRNG state from the source: %s', (_, prngState) => {
    const before = r12State();
    const source: PreviewSource = () => ({ bars: NEXT, prngState: prngState as never });
    expect(() => createEngine(source).submitMove(before, submit(before, 2, 4))).toThrow(
      'preview source returned an invalid PRNG state',
    );
  });

  it('receives the resolved board, the turn and the PRNG state, and its PRNG state is kept', () => {
    const before = r12State();
    const requests: unknown[] = [];
    const prngState = { algorithm: 'sfc32', words: [9, 8, 7, 6] } as const;
    const source: PreviewSource = (request) => {
      requests.push(request);
      return { bars: NEXT, prngState };
    };
    const result = createEngine(source).submitMove(before, submit(before, 2, 4));
    expect(requests).toEqual([
      {
        previewId: 2,
        turnNumber: 1,
        bars: result.state.bars,
        prngState: before.prngState,
        // CR-004 §7.2: the run context (level after the turn, unlock rows, Guardian charge)
        level: 1,
        unlockRows: 1,
        guardianCharges: 0,
      },
    ]);
    expect(result.state.prngState).toEqual(prngState);
  });

  it('cannot alias engine state: the stored preview is a copy of the returned row', () => {
    const before = r12State();
    const bars = [seg(0, 2, 2), seg(3, 4, 3)];
    const result = createEngine(() => ({ bars, prngState: before.prngState })).submitMove(
      before,
      submit(before, 2, 4),
    );
    bars[0] = seg(5, 1);
    expect(result.state.nextRow?.bars).toEqual(NEXT);
  });
});

describe('states that violate the precondition fail loudly (CONTRACT_V0 §4)', () => {
  it('a READY state without a locked preview', () => {
    const before = { ...r12State(), nextRow: null };
    expect(() => engine.submitMove(before, submit(before, 2, 4))).toThrow(EngineStateError);
  });

  it('a READY state with a supported bar already on the top row (the shift would leave the board)', () => {
    // a full column x0, y9..0 (ids 1-10) plus a movable bar (id 11) at x5
    const tower: BarSpec[] = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((y) => [0, y, 1]);
    const before = stateWith([...tower, [5, 9, 1]]);
    expect(() => engine.submitMove(before, submit(before, 11, 6))).toThrow(EngineStateError);
  });
});
