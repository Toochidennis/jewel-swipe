/**
 * Run lifecycle (04 D, 02 R10; Gate 3): NewRun with the fixed starting board (ADR-0015),
 * validated restore, snapshots, and save/resume reproducibility (spec 11 RNG-03).
 */
import {
  canonicalJson,
  validateGameState,
  validateRunStart,
  type GameState,
  type NewRunCommand,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, START_BOARD, type Engine } from '../src/index';
import { seedPrng } from '../src/prng';
import { advance, submit } from './helpers';

const command = (seed = 1, runId = 'run-0001'): NewRunCommand => ({
  type: 'NewRun',
  runId,
  seed,
  rulesVersion: '2.2',
  balanceVersion: '2.2',
  unlockBaseRows: 0,
});
const engine = createEngine();

const started = (seed = 1): GameState => {
  const result = engine.newRun(command(seed));
  if (result.status !== 'accepted') throw new Error('NewRun rejected');
  return result.state;
};

/** Plays a fixed policy: the first legal move, or Advance Row on a deadlock. */
function step(e: Engine, state: GameState) {
  const [move] = e.enumerateLegalMoves(state);
  return move === undefined
    ? e.advanceRow(state, advance(state))
    : e.submitMove(state, submit(state, move.blockId, move.targetX));
}

describe('starting board (03 D.8, ADR-0015)', () => {
  it('is the documented fixed board', () => {
    expect(START_BOARD.map(({ id, x, y, length }) => [id, x, y, length])).toEqual([
      [1, 0, 9, 2],
      [2, 2, 9, 2],
      [3, 6, 9, 2],
      [4, 2, 8, 2],
      [5, 6, 8, 2],
      [6, 6, 7, 1],
    ]);
  });

  it('teaches gravity: B 2→4 drops D into row 9, which clears for 8 (CR-003)', () => {
    const state = started();
    const result = engine.submitMove(state, submit(state, 2, 4));
    const types = result.events.map((e) => e.type);
    expect(types.slice(0, 5)).toEqual([
      'TurnStarted',
      'MoveCommitted',
      'BarsFell',
      'RowsCleared',
      'ScoreChanged',
    ]);
    expect(result.state.score).toBeGreaterThanOrEqual(8);
  });
});

describe('newRun', () => {
  it('creates a valid READY state at turn 0 with preview 1 locked', () => {
    const result = engine.newRun(command(7));
    expect(result.status).toBe('accepted');
    const state = result.state as GameState;
    expect(validateGameState(state)).toMatchObject({ ok: true });
    expect(validateRunStart(result.events)).toMatchObject({ ok: true });
    expect(state).toMatchObject({
      runId: 'run-0001',
      seed: 7,
      phase: 'READY',
      turnNumber: 0,
      score: 0,
      rowsClearedTotal: 0,
      level: 1,
      nextBarId: 7,
      nextPreviewId: 2,
    });
    expect(state.nextRow?.previewId).toBe(1);
    expect(state.prngState).not.toEqual(seedPrng(7)); // the first preview drew from it
    expect(result.events).toEqual([
      {
        type: 'PreviewLocked',
        turn: 0,
        sequence: 0,
        payload: { previewId: 1, rowDefinition: state.nextRow },
      },
    ]);
    expect(engine.enumerateLegalMoves(state).length).toBeGreaterThan(0);
  });

  it('is deterministic for identical inputs, and the seed drives the preview', () => {
    expect(canonicalJson(engine.newRun(command(42)))).toBe(
      canonicalJson(engine.newRun(command(42))),
    );
    const previews = new Set([1, 2, 3, 4, 5, 6].map((s) => canonicalJson(started(s).nextRow)));
    expect(previews.size).toBeGreaterThan(1);
  });

  it.each<[string, unknown, string, string]>([
    ['a malformed command', { type: 'NewRun' }, 'invalid', 'MALFORMED_COMMAND'],
    [
      'another command type',
      { type: 'AdvanceRow', runId: 'a', expectedTurn: 0 },
      'invalid',
      'MALFORMED_COMMAND',
    ],
    [
      'other rules',
      { ...command(), rulesVersion: '1.0' },
      'version_mismatch',
      'UNSUPPORTED_VERSION',
    ],
    [
      'other balance',
      { ...command(), balanceVersion: '3' },
      'version_mismatch',
      'UNSUPPORTED_VERSION',
    ],
  ])('rejects %s', (_, cmd, status, reason) => {
    const result = engine.newRun(cmd as NewRunCommand);
    expect(result).toMatchObject({ status, state: null, events: [], rejection: { reason } });
  });
});

describe('getStateSnapshot', () => {
  it('returns a detached copy with canonical key order', () => {
    const state = started();
    const snapshot = engine.getStateSnapshot(state);
    expect(snapshot).not.toBe(state);
    expect(snapshot.bars).not.toBe(state.bars);
    expect(JSON.stringify(snapshot)).toBe(canonicalJson(state));
  });
});

describe('restoreRun (02 R10: incompatible or corrupt saves fail with a recoverable result)', () => {
  it('restores a valid snapshot as a detached, equal state', () => {
    const state = started();
    const restored = engine.restoreRun(JSON.parse(JSON.stringify(state)));
    expect(restored.status).toBe('ok');
    if (restored.status === 'ok') expect(canonicalJson(restored.state)).toBe(canonicalJson(state));
    const direct = engine.restoreRun(state);
    expect(direct.status === 'ok' && direct.state !== state).toBe(true);
  });

  it.each<[string, (s: Record<string, unknown>) => unknown, string]>([
    ['not an object', () => 'save', 'INVALID_SNAPSHOT'],
    ['null', () => null, 'INVALID_SNAPSHOT'],
    [
      'an unreadable object',
      () =>
        Object.defineProperty({}, 'schemaVersion', {
          enumerable: true,
          get: () => {
            throw new Error('boom');
          },
        }),
      'INVALID_SNAPSHOT',
    ],
    ['an array', () => [], 'INVALID_SNAPSHOT'],
    [
      // Codex G3-01: the returned copy must be the validated one (JSON drops non-enumerable keys)
      'a non-enumerable required field',
      (s) => Object.defineProperty({ ...s }, 'seed', { value: 1, enumerable: false }),
      'INVALID_SNAPSHOT',
    ],
    ['schema 1 (pre-CR-004 save)', (s) => ({ ...s, schemaVersion: 1 }), 'UNSUPPORTED_SCHEMA'],
    ['other rules', (s) => ({ ...s, rulesVersion: '1.0' }), 'UNSUPPORTED_VERSION'],
    ['other balance', (s) => ({ ...s, balanceVersion: '1.0' }), 'UNSUPPORTED_VERSION'],
    [
      'no schema version',
      (s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'schemaVersion')),
      'INVALID_SNAPSHOT',
    ],
    [
      'a corrupt board',
      (s) => ({ ...s, bars: [{ id: 1, x: 0, y: 0, length: 9, styleId: 0 }] }),
      'INVALID_SNAPSHOT',
    ],
    ['an inconsistent score', (s) => ({ ...s, score: 4 }), 'INVALID_SNAPSHOT'],
  ])('rejects %s', (_, corrupt, reason) => {
    const snapshot = JSON.parse(JSON.stringify(started())) as Record<string, unknown>;
    const result = engine.restoreRun(corrupt(snapshot));
    expect(result).toMatchObject({ status: 'incompatible', reason });
    if (result.status === 'incompatible') expect(result.issues.length).toBeGreaterThan(0);
  });

  it('Codex G3-01: a field that starts failing on any later read never escapes and never yields an invalid state', () => {
    const snapshot = JSON.parse(JSON.stringify(started())) as Record<string, unknown>;
    for (let limit = 0; limit <= 12; limit++) {
      let reads = 0;
      const flaky = Object.defineProperty({ ...snapshot }, 'score', {
        enumerable: true,
        get: () => {
          reads += 1;
          if (reads > limit) throw new Error('gone');
          return 0;
        },
      });
      const result = engine.restoreRun(flaky);
      if (result.status === 'ok')
        expect(validateGameState(result.state)).toMatchObject({ ok: true });
      else expect(result.reason).toBe('INVALID_SNAPSHOT');
    }
  });

  it.each(['rulesVersion', 'balanceVersion'] as const)(
    'Codex G3-03: a %s getter that changes value never yields an ok state with other versions',
    (key) => {
      const snapshot = JSON.parse(JSON.stringify(started())) as Record<string, unknown>;
      for (let flip = 1; flip <= 6; flip++) {
        let reads = 0;
        const shifty = Object.defineProperty({ ...snapshot }, key, {
          enumerable: true,
          get: () => (++reads < flip ? '2.2' : '1.0'),
        });
        const result = engine.restoreRun(shifty);
        if (result.status === 'ok') expect(result.state[key]).toBe('2.2');
        else expect(result.reason).toBe('UNSUPPORTED_VERSION');
      }
    },
  );

  it('Codex G3-04: an unreadable or non-JSON save is INVALID_SNAPSHOT before any version check', () => {
    const snapshot = JSON.parse(JSON.stringify(started())) as Record<string, unknown>;
    const unreadable = (extra: Record<string, unknown>) =>
      Object.defineProperty({ ...snapshot, ...extra }, 'score', {
        enumerable: true,
        get: () => {
          throw new Error('gone');
        },
      });
    for (const save of [
      unreadable({ schemaVersion: 1 }),
      unreadable({ rulesVersion: '1.0' }),
      { ...snapshot, schemaVersion: 1, score: 0.5 },
      { ...snapshot, balanceVersion: '1.0', score: 0.5 },
    ]) {
      expect(engine.restoreRun(save)).toMatchObject({ reason: 'INVALID_SNAPSHOT' });
    }
  });

  it('a GAME_OVER save restores, and every command is then rejected with GAME_OVER', () => {
    let state = started(3);
    while (state.phase === 'READY') state = step(engine, state).state;
    const restored = engine.restoreRun(JSON.parse(JSON.stringify(state)));
    expect(restored.status).toBe('ok');
    if (restored.status !== 'ok') return;
    expect(engine.advanceRow(restored.state, advance(restored.state)).rejection?.reason).toBe(
      'GAME_OVER',
    );
    expect(engine.submitMove(restored.state, submit(restored.state, 1, 0)).rejection?.reason).toBe(
      'GAME_OVER',
    );
  });
});

describe('RNG-03: save and resume at any turn reproduces the uninterrupted run', () => {
  it.each([1, 99, 4294967295])('seed %i', (seed) => {
    const uninterrupted: string[] = [];
    let state = started(seed);
    for (let turn = 0; turn < 25 && state.phase === 'READY'; turn++) {
      const result = step(engine, state);
      uninterrupted.push(canonicalJson(result));
      state = result.state;
    }

    // a fresh engine and a JSON round trip of the save before every turn
    let resumed = started(seed);
    uninterrupted.forEach((expected) => {
      const restored = createEngine().restoreRun(
        JSON.parse(JSON.stringify(engine.getStateSnapshot(resumed))),
      );
      if (restored.status !== 'ok') throw new Error('restore failed');
      const result = step(createEngine(), restored.state);
      expect(canonicalJson(result)).toBe(expected);
      resumed = result.state;
    });
    expect(canonicalJson(resumed)).toBe(canonicalJson(state));
  });
});
