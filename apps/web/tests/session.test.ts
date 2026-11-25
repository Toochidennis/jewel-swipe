import { describe, expect, it } from 'vitest';
import { GameSession, SAVE_KEY, type SaveStore } from '../src/game/session';
import advanceFixture from '@prismline/game-contracts/fixtures/replay.advance-ins05.json';

function store(): SaveStore {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('GameSession', () => {
  it('starts the fixed board and accepts the teaching slide using the current turn', () => {
    const session = new GameSession(store(), 1);
    expect(session.state.turnNumber).toBe(0);
    expect(session.legalTargets(2)).toContain(4);
    const result = session.submit(2, 4);
    expect(result.status).toBe('accepted');
    expect(result.events.map((event) => event.type)).toContain('RowsCleared');
    expect(session.state.score).toBe(
      result.events.reduce(
        (sum, event) => sum + (event.type === 'RowsCleared' ? event.payload.pointsAwarded : 0),
        0,
      ),
    );
    expect(session.state.turnNumber).toBe(1);
  });

  it('rejects invalid, no-op and non-deadlocked advance commands without changing state', () => {
    const session = new GameSession(store(), 1);
    const before = session.state;
    expect(session.submit(9999, 0).rejection?.reason).toBe('UNKNOWN_BLOCK');
    expect(session.submit(2, 2).status).toBe('no_op');
    expect(session.advance().rejection?.reason).toBe('NOT_DEADLOCKED');
    expect(session.state).toBe(before);
    expect(session.isBusy).toBe(false);
  });

  it('ignores duplicate submissions throughout playback and unlocks explicitly', () => {
    const session = new GameSession(store(), 1);
    session.submit(2, 4);
    const before = session.state;
    expect(session.isBusy).toBe(true);
    expect(session.submit(1, 3).status).toBe('busy');
    expect(session.advance().status).toBe('busy');
    expect(session.state).toBe(before);
    session.finishPlayback();
    expect(session.isBusy).toBe(false);
  });

  it('persists resolved state before playback and restores a detached round trip', () => {
    const storage = store();
    const session = new GameSession(storage, 1);
    session.submit(2, 4);
    const restored = new GameSession(storage, 42);
    expect(restored.state).toEqual(session.state);
    expect(restored.state).not.toBe(session.state);
    expect(restored.isBusy).toBe(false);
    expect(restored.notice).toBe('Run resumed.');
  });

  it.each(['{"schemaVersion":99}', '{broken', 'null'])('replaces incompatible save %s', (raw) => {
    const storage = store();
    storage.setItem(SAVE_KEY, raw);
    const session = new GameSession(storage, 1);
    expect(session.notice).toContain('could not be resumed');
    expect(session.state.turnNumber).toBe(0);
    expect(JSON.parse(storage.getItem(SAVE_KEY) ?? '{}')).toEqual(session.state);
  });

  it('restarts even during playback with a new run id', () => {
    const session = new GameSession(store(), 1);
    const run = session.state.runId;
    session.submit(2, 4);
    expect(session.newRun(2).status).toBe('accepted');
    expect(session.state.runId).not.toBe(run);
    expect(session.state.seed).toBe(2);
    expect(session.isBusy).toBe(false);
  });

  it('exposes detached snapshots and engine-provided legal moves', () => {
    const session = new GameSession(store(), 1);
    expect(session.legalMoves()).toContainEqual({ blockId: 2, targetX: 4 });
    expect(session.snapshot()).toEqual(session.state);
    expect(session.snapshot()).not.toBe(session.state);
  });

  it('fails an invalid new-run seed without replacing the active run', () => {
    const session = new GameSession(store(), 1);
    const state = session.state;
    expect(() => session.newRun(-1)).toThrow();
    expect(session.state).toBe(state);
  });

  it('accepts Advance only on an engine-verified deadlocked saved board', () => {
    const storage = store();
    storage.setItem(SAVE_KEY, JSON.stringify(advanceFixture.data.initialState));
    const session = new GameSession(storage, 1);
    expect(session.legalMoves()).toEqual([]);
    const preview = session.state.nextRow;
    const result = session.advance();
    expect(result.status).toBe('accepted');
    expect(result.events.map((event) => event.type)).toContain('RowAdvanced');
    const insertion = result.events.find((event) => event.type === 'RowInserted');
    expect(insertion?.payload.previewId).toBe(preview?.previewId);
    expect(session.isBusy).toBe(true);
  });

  it('remains playable when browser storage is unavailable', () => {
    const unavailable = () => {
      throw new Error('storage denied');
    };
    const session = new GameSession(
      { getItem: unavailable, setItem: unavailable, removeItem: unavailable },
      1,
    );
    expect(session.submit(2, 4).status).toBe('accepted');
    expect(session.notice).toContain('unavailable');
  });
});
