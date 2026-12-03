import { describe, expect, it, vi } from 'vitest';
import { TIMING, playbackBudget } from '../src/fx/timing';
import { Preferences, PREFS_KEY } from '../src/settings';
import { Sequencer } from '../src/play/sequencer';
import { GameSession } from '../src/game/session';

describe('presentation preferences and clock', () => {
  it('shortens every turbo stage and removes motion from reduced', () => {
    for (const key of [
      'slide',
      'fallMin',
      'fallMax',
      'rise',
      'clear',
      'particleLife',
      'combo',
    ] as const)
      expect(TIMING.turbo[key]).toBeLessThan(TIMING.normal[key]);
    expect(TIMING.reduced.shake).toBe(0);
    expect(TIMING.reduced.charge + TIMING.reduced.clear).toBeGreaterThan(400);
  });
  it('compensates for frame boundaries to keep real Turbo turns near 0.6 normal', () => {
    for (const key of ['slide', 'fallMin', 'charge', 'sweep', 'rise'] as const) {
      expect(TIMING.turbo[key] / TIMING.normal[key]).toBeGreaterThanOrEqual(0.4);
      expect(TIMING.turbo[key] / TIMING.normal[key]).toBeLessThanOrEqual(0.5);
    }
  });
  it('budgets transcript stages without replaying adjacent fall ticks separately', () => {
    const session = new GameSession(
      { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      1,
    );
    const events = session.submit(2, 4).events;
    expect(playbackBudget(events, TIMING.normal)).toBeGreaterThan(
      playbackBudget(events, TIMING.turbo),
    );
    expect(playbackBudget([], TIMING.normal)).toBe(0);
    const fall = events.find((event) => event.type === 'BarsFell');
    if (!fall) throw Error('Teaching transcript must fall');
    expect(playbackBudget([fall, fall], TIMING.normal)).toBe(TIMING.normal.fallMax);
  });
  it('persists only preferences and respects the OS default', () => {
    const data = new Map([['prismline.save.v1', 'untouched']]);
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
    };
    const prefs = new Preferences(store, true);
    expect(prefs.value.animation).toBe('reduced');
    expect(prefs.value.vibration).toBe(true);
    prefs.set({
      animation: 'turbo',
      effects: 'reduced',
      sound: { volume: 0.3, muted: true },
      vibration: false,
    });
    expect(new Preferences(store, false).value).toEqual(prefs.value);
    expect(new Preferences(store, false).value.vibration).toBe(false);
    expect(data.get('prismline.save.v1')).toBe('untouched');
    expect(data.has(PREFS_KEY)).toBe(true);
  });
  it('recovers malformed or unavailable preference storage', () => {
    expect(new Preferences({ getItem: () => '{', setItem: vi.fn() }, false).value.animation).toBe(
      'normal',
    );
    const prefs = new Preferences(
      {
        getItem: () => {
          throw Error();
        },
        setItem: () => {
          throw Error();
        },
      },
      false,
    );
    expect(() => prefs.set({ animation: 'turbo' })).not.toThrow();
  });
  it('settles before unlocking on skip and cannot run later stages', async () => {
    const order: string[] = [];
    const clock = new Sequencer(
      () => order.push('settle'),
      () => order.push('unlock'),
      () => order.push('cancel'),
    );
    let resolve!: () => void;
    const run = clock.run([
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
      async () => {
        order.push('stale');
      },
    ]);
    clock.skip();
    expect(order).toEqual(['cancel', 'settle', 'unlock']);
    resolve();
    await run;
    expect(order).not.toContain('stale');
  });
  it('still settles and unlocks if cancelling an effect throws', async () => {
    let release!: () => void;
    const settle = vi.fn(),
      unlock = vi.fn();
    const clock = new Sequencer(settle, unlock, () => {
      throw Error('effect');
    });
    const run = clock.run([
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    ]);
    expect(() => clock.skip()).toThrow('effect');
    expect(settle).toHaveBeenCalledOnce();
    expect(unlock).toHaveBeenCalledOnce();
    release();
    await run;
  });
  it('releases the lock even if a stage throws', async () => {
    const unlock = vi.fn();
    const settle = vi.fn();
    const clock = new Sequencer(settle, unlock, vi.fn());
    await expect(
      clock.run([
        async () => {
          throw Error('stage');
        },
      ]),
    ).rejects.toThrow('stage');
    expect(settle).toHaveBeenCalledOnce();
    expect(unlock).toHaveBeenCalledOnce();
  });
});
