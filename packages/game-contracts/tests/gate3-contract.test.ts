/**
 * Contract 1.0.0 additions (Gate 3, ADR-0017): NewRun events, state checksum, score
 * consistency (F-03), plain objects only (F-05) and replays that start from a NewRun.
 */
import { describe, expect, it } from 'vitest';
import {
  fnv1a32,
  stateChecksum,
  validateFixture,
  validateGameState,
  validateRunStart,
} from '../src/index';
import { clone, readyState } from './helpers';

type Json = ReturnType<typeof JSON.parse>;
const issues = (r: { ok: boolean; issues?: readonly string[] }) =>
  (r.ok ? [] : [...(r.issues ?? [])]).join('\n');

const locked = (previewId = 1): Json => ({
  type: 'PreviewLocked',
  turn: 0,
  sequence: 0,
  payload: {
    previewId,
    rowDefinition: {
      previewId,
      bars: [
        { x: 0, length: 2, styleId: 1 },
        { x: 3, length: 4, styleId: 2 },
      ],
    },
  },
});

describe('validateRunStart (NewRun events, turn 0)', () => {
  it('accepts PreviewLocked, optionally followed by DeadlockDetected', () => {
    expect(issues(validateRunStart([locked()]))).toBe('');
    const deadlock = { type: 'DeadlockDetected', turn: 0, sequence: 1, payload: {} };
    expect(issues(validateRunStart([locked(), deadlock]))).toBe('');
  });

  it.each<[string, Json, string]>([
    ['not an array', {}, 'expected non-empty array'],
    ['empty', [], 'expected non-empty array'],
    ['a malformed event', [{ type: 'PreviewLocked' }], 'events[0]'],
    ['a later turn', [{ ...locked(), turn: 1 }], 'turn must be 0'],
    ['a wrong sequence', [{ ...locked(), sequence: 1 }], 'sequence must be 0'],
    ['preview id 2', [locked(2)], 'the first preview id must be 1'],
    [
      'other events',
      [{ type: 'GameEnded', turn: 0, sequence: 0, payload: { reason: 'TOP_ROW_OCCUPIED' } }],
      'expected PreviewLocked, optionally followed by DeadlockDetected',
    ],
  ])('rejects %s', (_, events, expected) => {
    expect(issues(validateRunStart(events))).toContain(expected);
  });
});

describe('state checksum: FNV-1a 32 over the UTF-8 canonical JSON', () => {
  it('matches published FNV-1a vectors and an independent multi-byte value', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
    expect(fnv1a32('é€\u{1F600}x')).toBe(3396599386); // Python: 1-, 2-, 3- and 4-byte UTF-8
  });

  it('is 8 hex digits, ignores key order, and changes with the state', () => {
    const s = readyState();
    const checksum = stateChecksum(s);
    expect(checksum).toMatch(/^[0-9a-f]{8}$/);
    const reordered = Object.fromEntries(Object.entries(s).reverse());
    expect(stateChecksum(reordered as never)).toBe(checksum);
    expect(stateChecksum({ ...s, turnNumber: 1 })).not.toBe(checksum);
  });
});

describe('F-03: score consistent with cleared rows (CR-003)', () => {
  it.each([
    [0, 0, true],
    [8, 1, true],
    [48, 3, true], // CR-003: 2 rows in wave 1 (16) + 1 row in wave 2 (32)
    [80, 10, true],
    [4, 0, false],
    [0, 1, false],
    [8, 2, false],
    [12, 1, false],
  ])('score %i with %i rows: valid=%s', (score, rows, ok) => {
    const s = { ...readyState(), score, rowsClearedTotal: rows, level: 1 + Math.floor(rows / 10) };
    const text = issues(validateGameState(s));
    if (ok) expect(text).toBe('');
    else expect(text).toContain('score: must be 0 with no cleared rows');
  });
});

describe('F-05: only plain objects', () => {
  it('rejects objects with another prototype; a null prototype is plain', () => {
    const instance = Object.assign(Object.create({ kind: 'not plain' }) as object, readyState());
    expect(issues(validateGameState(instance))).toContain('expected object');
    expect(issues(validateGameState(Object.assign(Object.create(null), readyState())))).toBe('');
  });
});

describe('replays starting from NewRun (seeded)', () => {
  const finalState = (): Json => ({ ...readyState(), runId: 'run-0001' });
  const replay = (): Json => ({
    fixtureId: 'replay.sample-seeded',
    contractsVersion: '3.0.0',
    kind: 'replay',
    normative: false,
    specRefs: ['02 R10'],
    description: 'sample',
    notes: '',
    data: {
      previewSource: 'seeded',
      initialState: null,
      previews: [],
      steps: [
        {
          command: {
            type: 'NewRun',
            runId: 'run-0001',
            seed: 1,
            rulesVersion: '2.2',
            balanceVersion: '2.2',
            unlockBaseRows: 0,
          },
          status: 'accepted',
          events: [locked()],
          stateChecksum: 'deadbeef',
        },
      ],
      finalState: finalState(),
    },
  });

  it('accepts a well-formed seeded replay', () => {
    expect(issues(validateFixture(replay()))).toBe('');
  });

  const newRun = (r: Json): Json => r.data.steps[0];
  const cases: [string, (r: Json) => void, string][] = [
    ['an unknown preview source', (r) => (r.data.previewSource = 'x'), 'previewSource: expected'],
    [
      'fixture previews in a seeded replay',
      (r) => (r.data.previews = [[{ x: 0, length: 2, styleId: 0 }]]),
      'previews: must be empty for a seeded replay',
    ],
    [
      'an initial state with an opening NewRun',
      (r) => (r.data.initialState = readyState()),
      'initialState: must be null exactly when the first step is a NewRun',
    ],
    [
      'a rejected opening NewRun',
      (r) => {
        newRun(r).status = 'invalid';
        newRun(r).events = [];
      },
      'the opening NewRun must be accepted',
    ],
    [
      'bad NewRun events',
      (r) => (newRun(r).events = [locked(2)]),
      'the first preview id must be 1',
    ],
    ['a bad checksum', (r) => (newRun(r).stateChecksum = 'XYZ'), 'stateChecksum: expected 8'],
    [
      'a NewRun after the first step',
      (r) => r.data.steps.push(clone(newRun(r))),
      'steps[1]: NewRun is only allowed as the first step',
    ],
    [
      'a missing initial state without NewRun',
      (r) =>
        (r.data.steps = [
          {
            command: { type: 'AdvanceRow', runId: 'run-0001', expectedTurn: 0 },
            status: 'invalid',
            events: [],
            stateChecksum: 'deadbeef',
          },
        ]),
      'initialState: must be null exactly when the first step is a NewRun',
    ],
  ];
  it.each(cases)('rejects %s', (_, mutate, expected) => {
    const r = clone(replay());
    mutate(r);
    expect(issues(validateFixture(r))).toContain(expected);
  });
});
