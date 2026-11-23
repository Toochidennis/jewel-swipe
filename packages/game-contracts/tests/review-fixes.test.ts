/**
 * Regression tests for Gate 0 review round 1 (Claude R-01..R-11, Codex X-01..X-03).
 */
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  ContractError,
  validateCommand,
  validateEvent,
  validateGameState,
  validateTranscript,
} from '../src/index';
import { gameOverState, r12Events, readyState } from './helpers';

type Json = ReturnType<typeof JSON.parse>;
const issues = (r: { ok: boolean; issues?: readonly string[] }) =>
  (r.ok ? [] : [...(r.issues ?? [])]).join('\n');
const ev = (type: string, payload: Json) => ({ type, turn: 1, sequence: 2, payload });

describe('X-01 / R-02: validators never throw on hostile JSON or JS values', () => {
  const hostile: unknown[] = [
    JSON.parse('{"valueOf":null,"toString":null}'),
    Symbol('s'),
    10n,
    Object.create(null),
  ];
  it.each(hostile.map((h, i) => [i, h]))('hostile value #%i in numeric payload fields', (_, h) => {
    const events = [
      ev('ScoreChanged', { from: h, to: 100, delta: 100 }),
      ev('ScoreChanged', { from: 0, to: h, delta: h }),
      ev('LevelChanged', { fromLevel: h, toLevel: 2 }),
      ev('LevelChanged', { fromLevel: 1, toLevel: h }),
      ev('BoardShiftedUp', { barIds: [1], fromRows: [h], toRows: [4] }),
      ev('BoardShiftedUp', { barIds: [1], fromRows: [5], toRows: [h] }),
      ev('BarsFell', { tickNumber: 1, moves: [{ blockId: 1, fromY: h, toY: 2 }] }),
      ev('MoveCommitted', { blockId: 1, fromX: h, toX: 2 }),
    ];
    for (const e of events) {
      let result: ReturnType<typeof validateEvent> | undefined;
      expect(() => (result = validateEvent(e))).not.toThrow();
      expect(result?.ok).toBe(false);
    }
  });
});

describe('X-02 / R-04: sparse arrays and non-plain values', () => {
  it('rejects sparse PRNG words and sparse id arrays', () => {
    const s = readyState();
    s.prngState.words = new Array(4);
    expect(issues(validateGameState(s))).toContain('prngState.words');
    expect(
      issues(
        validateEvent(
          ev('RowsCleared', {
            waveIndex: 1,
            rowIndices: new Array(1),
            removedBarIds: [1],
            pointsAwarded: 100,
          }),
        ),
      ),
    ).toContain('payload.rowIndices');
  });

  it('canonicalJson rejects holes, non-plain objects and cycles with ContractError', () => {
    const cyclic: Json = { a: 1 };
    cyclic.self = cyclic;
    const holey = [1, 2, 3];
    delete holey[1];
    for (const bad of [holey, new Date(0), new Map(), cyclic, { nested: [new Set()] }]) {
      expect(() => canonicalJson(bad)).toThrow(ContractError);
    }
    expect(canonicalJson(Object.assign(Object.create(null), { b: 1, a: 2 }))).toBe('{"a":2,"b":1}');
  });
});

describe('X-03 / R-03: only own fields count', () => {
  it('rejects a command whose fields are inherited', () => {
    const inherited = Object.create({ type: 'AdvanceRow', runId: 'a', expectedTurn: 0 });
    expect(validateCommand(inherited).ok).toBe(false);
  });
  it('rejects a state whose fields are inherited', () => {
    expect(issues(validateGameState(Object.create(readyState())))).toContain('missing field');
  });
});

describe('R-05: transcript cross-checks', () => {
  it('pointsAwarded must follow 02 R07 for the wave', () => {
    const e = r12Events();
    e[3].payload.pointsAwarded = 7;
    e[4].payload = { from: 0, to: 7, delta: 7 };
    expect(issues(validateTranscript(e))).toContain('pointsAwarded must be 100');
  });
  it('RowAdvanced.previewId must equal RowInserted.previewId', () => {
    const e = r12Events().filter(
      (x: Json) => !['BarsFell', 'RowsCleared', 'ScoreChanged'].includes(x.type),
    );
    e[1] = { ...e[1], type: 'RowAdvanced', payload: { previewId: 5 } };
    const renumbered = e.map((x: Json, i: number) => ({ ...x, sequence: i }));
    expect(issues(validateTranscript(renumbered))).toContain(
      'RowAdvanced.previewId must equal RowInserted.previewId',
    );
  });
  it('PreviewLocked.previewId must be newer than the inserted preview', () => {
    const e = r12Events();
    e[7].payload.previewId = 1;
    e[7].payload.rowDefinition.previewId = 1;
    expect(issues(validateTranscript(e))).toContain(
      'PreviewLocked.previewId must exceed RowInserted.previewId',
    );
  });
  it('LevelChanged requires at least one RowsCleared in the turn', () => {
    const e = r12Events().filter((x: Json) => !['RowsCleared', 'ScoreChanged'].includes(x.type));
    e.splice(e.length - 1, 0, {
      type: 'LevelChanged',
      turn: 1,
      sequence: 0,
      payload: { fromLevel: 1, toLevel: 2 },
    });
    const renumbered = e.map((x: Json, i: number) => ({ ...x, sequence: i }));
    expect(issues(validateTranscript(renumbered))).toContain('LevelChanged requires a RowsCleared');
  });
});

describe('R-06: unreachable states', () => {
  it('GAME_OVER requires at least one accepted turn', () => {
    const s = gameOverState();
    s.turnNumber = 0;
    expect(issues(validateGameState(s))).toContain(
      'turnNumber: must be at least 1 when phase is GAME_OVER',
    );
  });
  it('the locked preview is the most recently allocated id', () => {
    const s = readyState();
    s.nextPreviewId = 5;
    expect(issues(validateGameState(s))).toContain(
      'nextRow.previewId: must equal nextPreviewId - 1',
    );
  });
});
