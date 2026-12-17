/** CR-005 §2.1, §2.3: the Revive command, `revived` state flag, RunRevived and its grammar. */
import { describe, expect, it } from 'vitest';
import {
  REJECTION_PRECEDENCE,
  REVIVE_ROWS,
  rejectionStatus,
  validateCommand,
  validateEvent,
  validateFixture,
  validateGameState,
  validateReviveTranscript,
  validateTranscript,
} from '../src/index';
import { gameOverState, r12Events, readyState } from './helpers';

type Json = ReturnType<typeof JSON.parse>;

const ev = (type: string, payload: Json, sequence: number, turn = 5): Json => ({
  type,
  turn,
  sequence,
  payload,
});
const preview = (): Json => r12Events().find((e) => e.type === 'PreviewLocked')?.payload;
const revived = (removed: number[] = [3, 7], extra: Json[] = []): Json[] => {
  const events = [
    ev('TurnStarted', { turnNumber: 5 }, 0),
    ev('RunRevived', { rows: [0, 1, 2], removedBarIds: removed }, 1),
    ...extra,
    ev('PreviewLocked', preview(), 2 + extra.length),
  ];
  return events;
};
const fizzle = (blockId: number, sequence: number, reason = 'REVIVE'): Json =>
  ev('SpecialFizzled', { blockId, kind: 'spark', reason, depth: null, waveIndex: null }, sequence);

describe('Revive command (CR-005 §2.1)', () => {
  it('accepts exactly type, runId and expectedTurn', () => {
    expect(validateCommand({ type: 'Revive', runId: 'r1', expectedTurn: 4 }).ok).toBe(true);
    const extra = validateCommand({ type: 'Revive', runId: 'r1', expectedTurn: 4, x: 1 });
    expect(extra.ok).toBe(false);
    const missing = validateCommand({ type: 'Revive', runId: 'r1' });
    expect(missing.ok).toBe(false);
  });
  it('names Revive among the expected command types', () => {
    const r = validateCommand({ type: 'Nope' });
    expect(r.ok ? [] : r.issues).toEqual([
      'command.type: expected "NewRun", "SubmitMove", "AdvanceRow" or "Revive"',
    ]);
  });
  it('appends NOT_GAME_OVER then ALREADY_REVIVED to the precedence, both invalid', () => {
    expect(REJECTION_PRECEDENCE.slice(-2)).toEqual(['NOT_GAME_OVER', 'ALREADY_REVIVED']);
    expect(rejectionStatus('NOT_GAME_OVER')).toBe('invalid');
    expect(rejectionStatus('ALREADY_REVIVED')).toBe('invalid');
    expect(REVIVE_ROWS).toBe(3);
  });
});

describe('GameState.revived (CR-005 §2.3)', () => {
  it('is optional and only true', () => {
    expect(validateGameState(readyState()).ok).toBe(true);
    expect(validateGameState({ ...readyState(), revived: true }).ok).toBe(true);
    expect(validateGameState({ ...gameOverState(), revived: true }).ok).toBe(true);
    const r = validateGameState({ ...readyState(), revived: false });
    expect(r.ok ? [] : r.issues).toEqual(['revived: expected true when present']);
  });
});

describe('RunRevived and REVIVE fizzles', () => {
  it('validates the RunRevived payload', () => {
    expect(validateEvent(ev('RunRevived', { rows: [0, 1, 2], removedBarIds: [2] }, 1)).ok).toBe(
      true,
    );
    expect(validateEvent(ev('RunRevived', { rows: [0, 1], removedBarIds: [2] }, 1)).ok).toBe(false);
    expect(validateEvent(ev('RunRevived', { rows: [0, 1, 2], removedBarIds: [] }, 1)).ok).toBe(
      false,
    );
    expect(validateEvent(ev('RunRevived', { rows: [0, 1, 2], removedBarIds: [4, 2] }, 1)).ok).toBe(
      false,
    );
  });
  it('accepts a REVIVE fizzle only with null depth and wave', () => {
    expect(validateEvent(fizzle(3, 2)).ok).toBe(true);
    const bad = ev(
      'SpecialFizzled',
      { blockId: 3, kind: 'spark', reason: 'REVIVE', depth: 1, waveIndex: 1 },
      2,
    );
    expect(validateEvent(bad).ok).toBe(false);
  });
});

describe('validateReviveTranscript (CR-005 §2.3)', () => {
  const issues = (events: Json[]) => {
    const r = validateReviveTranscript(events);
    return r.ok ? [] : r.issues;
  };
  it('accepts TurnStarted RunRevived SpecialFizzled(REVIVE)* PreviewLocked [DeadlockDetected]', () => {
    expect(issues(revived())).toEqual([]);
    expect(issues(revived([3, 7], [fizzle(3, 2), fizzle(7, 3)]))).toEqual([]);
    expect(issues([...revived(), ev('DeadlockDetected', {}, 3)])).toEqual([]);
  });
  it('rejects a non-array or empty input and bad events', () => {
    expect(issues([])).toEqual(['revive: expected non-empty array']);
    expect(validateReviveTranscript('x').ok).toBe(false);
    expect(issues([{ type: 'Nope' }])[0]).toMatch(/^events\[0\]: /);
  });
  it('rejects wrong turns, sequences and order', () => {
    const wrongTurn = revived();
    wrongTurn[1] = ev('RunRevived', { rows: [0, 1, 2], removedBarIds: [3] }, 1, 6);
    expect(issues(wrongTurn)).toContain('events[1]: turn must be 5');
    const wrongSeq = revived();
    wrongSeq[2] = ev('PreviewLocked', preview(), 7);
    expect(issues(wrongSeq)).toContain('events[2]: sequence must be 2');
    const badStart = revived();
    badStart[0] = ev('TurnStarted', { turnNumber: 4 }, 0);
    expect(issues(badStart)).toContain('TurnStarted.turnNumber must equal the turn');
    expect(issues([ev('DeadlockDetected', {}, 0)])).toContain(
      'revive: expected TurnStarted, RunRevived, SpecialFizzled(REVIVE)*, PreviewLocked, optionally DeadlockDetected',
    );
  });
  it('checks each REVIVE fizzle against the removed bars, in id order', () => {
    expect(issues(revived([3, 7], [fizzle(5, 2)]))).toContain(
      'events[2]: a REVIVE fizzle must reference a bar removed by RunRevived',
    );
    expect(issues(revived([3, 7], [fizzle(7, 2), fizzle(3, 3)]))).toContain(
      'REVIVE fizzles must be in id order',
    );
    expect(issues(revived([3, 7], [fizzle(3, 2, 'GUARDIAN')]))).toContain(
      'revive: expected TurnStarted, RunRevived, SpecialFizzled(REVIVE)*, PreviewLocked, optionally DeadlockDetected',
    );
  });
  it('never fits the turn grammar', () => {
    expect(validateTranscript(revived()).ok).toBe(false);
  });
});

describe('replay steps dispatch Revive to the revive grammar', () => {
  const fixture = (step: Json): Json => {
    const sample = JSON.parse(
      JSON.stringify({
        fixtureId: 'replay.cr005-probe',
        contractsVersion: '3.0.0',
        kind: 'replay',
        normative: false,
        specRefs: ['CR-005'],
        description: 'probe',
        notes: '',
        data: {
          previewSource: 'fixture',
          initialState: gameOverState(),
          previews: [],
          steps: [step],
          finalState: readyState(),
        },
      }),
    ) as Json;
    return sample;
  };
  it('accepts an accepted Revive step with revive events', () => {
    const step = {
      command: { type: 'Revive', runId: 'fixture-game-over', expectedTurn: 4 },
      status: 'accepted',
      events: revived(),
      stateChecksum: '0123abcd',
    };
    const r = validateFixture(fixture(step));
    expect(r.ok ? [] : r.issues).toEqual([]);
  });
  it('reports revive grammar issues on the step', () => {
    const step = {
      command: { type: 'Revive', runId: 'fixture-game-over', expectedTurn: 4 },
      status: 'accepted',
      events: [ev('TurnStarted', { turnNumber: 5 }, 0)],
      stateChecksum: '0123abcd',
    };
    const r = validateFixture(fixture(step));
    expect(r.ok ? [] : r.issues.join('\n')).toMatch(/steps\[0\]: revive: expected TurnStarted/);
  });
});
