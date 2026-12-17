import { describe, expect, it } from 'vitest';
import { PlayerProfile, PROFILE_KEY } from '../src/game/profile';
import { GameSession, SAVE_KEY } from '../src/game/session';

function store() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}
describe('separate Player Level profile', () => {
  it('counts only new accepted turns, including a different run and a losing turn', () => {
    const s = store(),
      p = new PlayerProfile(s);
    const before = { runId: 'a', turnNumber: 0, rowsClearedTotal: 0 };
    const after = { runId: 'a', turnNumber: 1, rowsClearedTotal: 11 };
    p.count(before, after);
    expect(p.value).toEqual({ lifetimeRows: 11, lastCounted: { runId: 'a', turnNumber: 1 } });
    p.count(before, after);
    new PlayerProfile(s).count(before, after);
    p.count(before, { ...after, turnNumber: 0 });
    expect(new PlayerProfile(s).value.lifetimeRows).toBe(11);
    p.count({ ...before, runId: 'b' }, { ...after, runId: 'b', rowsClearedTotal: 20 });
    expect(p.level).toBe(4);
    expect(p.unlockBaseRows).toBe(27);
    expect(s.data.has(SAVE_KEY)).toBe(false);
  });
  it('persists across reload and Try again and sends the profile unlock base', () => {
    const s = store();
    s.setItem(
      PROFILE_KEY,
      JSON.stringify({ lifetimeRows: 20, lastCounted: { runId: 'old', turnNumber: 4 } }),
    );
    const session = new GameSession(s, 1);
    expect(session.state.unlockBaseRows).toBe(20);
    session.submit(2, 4);
    expect(session.profile.value.lifetimeRows).toBe(21);
    const restored = new GameSession(s, 1);
    expect(restored.profile.value.lifetimeRows).toBe(21);
    restored.newRun(2);
    expect(restored.state.unlockBaseRows).toBe(21);
    expect(restored.profile.level).toBe(3);
  });
  it.each(['{', 'null', '{}', '{"lifetimeRows":-1}', '{"lifetimeRows":1.5}'])(
    'rejects malformed profile %s',
    (raw) => {
      const s = store();
      s.setItem(PROFILE_KEY, raw);
      expect(new PlayerProfile(s).level).toBe(1);
    },
  );
  it('plays with unavailable storage', () => {
    const p = new PlayerProfile({
      getItem: () => {
        throw Error();
      },
      setItem: () => {
        throw Error();
      },
    });
    expect(() =>
      p.count({ rowsClearedTotal: 0 }, { runId: 'a', turnNumber: 1, rowsClearedTotal: 1 }),
    ).not.toThrow();
    expect(p.value.lifetimeRows).toBe(1);
  });
});
