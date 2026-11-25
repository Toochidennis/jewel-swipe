/**
 * Regression tests for Gate 0 review round 1 (Claude R-01..R-11, Codex X-01..X-03).
 */
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  ContractError,
  validateCommand,
  validateEvent,
  validateFixture,
  validateGameState,
  validateRowDefinition,
  validateTranscript,
} from '../src/index';
import transcript from '../fixtures/transcript.r12-sample.json' with { type: 'json' };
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
            specials: [],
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
    // F-05: a non-plain object is not a state at all
    expect(issues(validateGameState(Object.create(readyState())))).toContain('expected object');
  });
});

describe('R-05: transcript cross-checks', () => {
  it('pointsAwarded must follow CR-003 for the wave', () => {
    const e = r12Events();
    e[3].payload.pointsAwarded = 7;
    e[4].payload = { from: 0, to: 7, delta: 7 };
    expect(issues(validateTranscript(e))).toContain('pointsAwarded must be 8');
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
      'PreviewLocked.previewId must equal RowInserted.previewId + 1',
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

describe('Gate 0 review round 2 (Codex Y-01..Y-03, Claude S-01..S-03)', () => {
  const padded = <T>(items: T[], hole: number): T[] => {
    const a = [...items];
    Reflect.deleteProperty(a, hole);
    (a as unknown as Record<string, unknown>).extra = 1;
    return a;
  };

  it('Y-01 / S-01: a hole padded by an extra property is still rejected, never thrown', () => {
    const s = readyState();
    s.prngState.words = padded([1, 2, 3, 4], 1);
    expect(issues(validateGameState(s))).toContain('prngState.words');
    const t = readyState();
    t.bars = padded(t.bars, 1);
    expect(() => validateGameState(t)).not.toThrow();
    expect(issues(validateGameState(t))).toContain('bars: expected array');
    expect(() => canonicalJson(padded([1, 2, 3], 1))).toThrow(ContractError);
  });

  it('Y-02 / S-02: throwing getters and revoked proxies become issues, not exceptions', () => {
    const getter = {
      get type(): string {
        throw new Error('getter');
      },
    };
    expect(issues(validateCommand(getter))).toContain('command: value could not be read');
    expect(issues(validateEvent(getter))).toContain('event: value could not be read');
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    const proxy = revocable.proxy;
    expect(issues(validateCommand(proxy))).toContain('command: value could not be read');
    expect(issues(validateGameState(proxy))).toContain('state: value could not be read');
    expect(issues(validateEvent(proxy))).toContain('event: value could not be read');
    expect(issues(validateTranscript([proxy]))).toContain('transcript: value could not be read');
    expect(issues(validateFixture(proxy))).toContain('fixture: value could not be read');
    expect(issues(validateRowDefinition(proxy))).toContain('row: value could not be read');
  });

  it('S-02: canonicalJson wraps any other failure (e.g. deep nesting, revoked proxy) in ContractError', () => {
    let deep: unknown = 0;
    for (let i = 0; i < 200_000; i++) deep = [deep];
    expect(() => canonicalJson(deep)).toThrow(ContractError);
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    expect(() => canonicalJson(revocable.proxy)).toThrow(ContractError);
  });

  it('Y-03: the transcript fixture wrapper needs an own events field', () => {
    const fixture = JSON.parse(JSON.stringify(transcript));
    fixture.data = Object.create({ events: fixture.data.events });
    expect(issues(validateFixture(fixture))).toContain('fixture.data: expected object'); // F-05
  });

  it('S-03: RowInserted geometry must satisfy the incoming-row grammar', () => {
    const full = ev('RowInserted', {
      previewId: 1,
      bars: [
        { id: 5, x: 0, y: 9, length: 4, styleId: 0 },
        { id: 6, x: 4, y: 9, length: 4, styleId: 0 },
      ],
    });
    expect(issues(validateEvent(full))).toContain('payload.bars: must have 1-3 empty cells');
  });

  it('S-03: an Advance turn that survives reports DeadlockDetected or DeadlockCleared', () => {
    const e = r12Events().filter(
      (x: Json) => !['BarsFell', 'RowsCleared', 'ScoreChanged'].includes(x.type),
    );
    e[1] = { ...e[1], type: 'RowAdvanced', payload: { previewId: 1 } };
    const renumbered = e.map((x: Json, i: number) => ({ ...x, sequence: i }));
    expect(issues(validateTranscript(renumbered))).toContain(
      'an Advance turn must end with DeadlockDetected or DeadlockCleared after PreviewLocked',
    );
  });
});
