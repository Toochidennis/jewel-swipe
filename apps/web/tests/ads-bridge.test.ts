import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ADS_KEY,
  AdsBridge,
  BREAK_MS,
  browserAdsEnv,
  randomId,
  WAIT_MS,
  type AdsEnv,
  type HostWindow,
} from '../src/ads/bridge';

type Msg = Record<string, unknown>;
function setup(options: { host?: boolean; stored?: string | null; throwOnSet?: boolean } = {}) {
  const sent: Msg[] = [];
  const store = new Map<string, string>();
  if (options.stored != null) store.set(ADS_KEY, options.stored);
  const win: HostWindow = {};
  if (options.host !== false)
    win.GameHost = { postMessage: (m) => sent.push(JSON.parse(m) as Msg) };
  let now = 1_000;
  let ids = 0;
  const intervals: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const env: AdsEnv = {
    window: win,
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => {
        if (options.throwOnSet) throw new Error('full');
        store.set(k, v);
      },
    },
    now: () => now,
    every: (_ms, fn) => {
      intervals.push(fn);
      return () => intervals.splice(intervals.indexOf(fn), 1);
    },
    after: (_ms, fn) => {
      const id = ++timerId;
      timers.set(id, fn);
      return () => timers.delete(id);
    },
    randomId: () => `request-${++ids}`,
  };
  const bridge = new AdsBridge(env);
  const changes = vi.fn();
  bridge.onChange(changes);
  return {
    bridge,
    sent,
    store,
    win,
    changes,
    receive: (v: unknown) => win.PrismlineHost?.receive(v),
    advance: (ms: number) => {
      now += ms;
      for (const fn of [...intervals]) fn();
    },
    fireTimers: () => {
      for (const fn of [...timers.values()]) fn();
    },
  };
}
const caps = (patch: Msg = {}): Msg => ({
  version: 1,
  type: 'rewarded.capabilities',
  enabled: true,
  bridgeToken: 'token',
  placements: ['run_revive'],
  interstitialBreaks: true,
  ...patch,
});
const ticket = { runId: 'run-a', turnNumber: 12 };

describe('handshake', () => {
  it('sends ready, retries until capabilities arrive and validates them', () => {
    const t = setup();
    t.bridge.start();
    expect(t.sent[0]).toMatchObject({ type: 'rewarded.ready', pendingRequestId: null });
    t.advance(1000);
    expect(t.sent).toHaveLength(2);
    for (const bad of [
      caps({ version: 2 }),
      caps({ enabled: 'yes' }),
      caps({ bridgeToken: '' }),
      caps({ bridgeToken: 3 }),
      caps({ placements: 'run_revive' }),
      caps({ placements: [1] }),
      null,
      [],
    ])
      t.receive(bad);
    expect(t.bridge.reviveAvailable).toBe(false);
    t.receive(caps());
    expect(t.changes).toHaveBeenCalled();
    expect(t.bridge.reviveAvailable).toBe(true);
    expect(t.bridge.breaksAvailable).toBe(true);
    t.advance(1000);
    expect(t.sent).toHaveLength(2);
    t.bridge.stop();
    expect(t.win.PrismlineHost).toBeUndefined();
  });
  it('reports nothing available without a host or with rewarded disabled', () => {
    const t = setup({ host: false });
    t.bridge.start();
    t.receive(caps());
    expect(t.bridge.reviveAvailable).toBe(false);
    expect(t.bridge.requestRevive(ticket)).toBe(false);
    expect(t.bridge.requestBreak(() => {})).toBe(false);
    const u = setup();
    u.bridge.start();
    u.receive(caps({ enabled: false, interstitialBreaks: undefined }));
    expect(u.bridge.reviveAvailable).toBe(false);
    expect(u.bridge.breaksAvailable).toBe(false);
    u.receive(caps({ enabled: false }));
    expect(u.bridge.breaksAvailable).toBe(true);
  });
});

describe('rewarded second chance', () => {
  it('posts one request with the token and applies an earned result once', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    const earned = vi.fn(() => 'applied' as const);
    t.bridge.onEarned = earned;
    expect(t.bridge.requestRevive(ticket)).toBe(true);
    expect(t.bridge.requestRevive(ticket)).toBe(false);
    expect(t.bridge.waiting).toBe(true);
    expect(t.sent.at(-1)).toMatchObject({
      type: 'rewarded.request',
      requestId: 'request-1',
      placement: 'run_revive',
      bridgeToken: 'token',
    });
    t.receive({ requestId: 'request-1', status: 'earned' });
    expect(earned).toHaveBeenCalledWith(expect.objectContaining(ticket));
    expect(t.bridge.waiting).toBe(false);
    expect(t.sent.at(-1)).toMatchObject({ type: 'rewarded.ack', requestId: 'request-1' });
    t.receive({ requestId: 'request-1', status: 'earned' });
    expect(earned).toHaveBeenCalledTimes(1);
    expect(t.sent.at(-1)).toMatchObject({ type: 'rewarded.ack', requestId: 'request-1' });
  });
  it('reports other statuses, ignores bad results and acks unknown ids', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    const notEarned = vi.fn();
    t.bridge.onNotEarned = notEarned;
    t.bridge.requestRevive(ticket);
    t.receive({ requestId: 'request-1', status: 'maybe' });
    t.receive({ requestId: 7, status: 'earned' });
    expect(t.bridge.waiting).toBe(true);
    t.receive({ requestId: 'request-1', status: 'cancelled' });
    expect(notEarned).toHaveBeenCalledTimes(1);
    t.receive({ requestId: 'someone-else', status: 'earned' });
    expect(t.sent.at(-1)).toMatchObject({ type: 'rewarded.ack', requestId: 'someone-else' });
  });
  it('defers an earned result during playback and applies it later', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    let outcome: 'defer' | 'applied' = 'defer';
    const earned = vi.fn(() => outcome);
    t.bridge.onEarned = earned;
    t.bridge.requestRevive(ticket);
    t.receive({ requestId: 'request-1', status: 'earned' });
    expect(t.sent.at(-1)?.type).toBe('rewarded.request');
    outcome = 'applied';
    t.bridge.retryDeferred();
    expect(earned).toHaveBeenCalledTimes(2);
    expect(t.sent.at(-1)).toMatchObject({ type: 'rewarded.ack', requestId: 'request-1' });
  });
  it('unlocks after 90 s but still applies a late earned result', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    const earned = vi.fn(() => 'applied' as const);
    t.bridge.onEarned = earned;
    t.bridge.requestRevive(ticket);
    t.advance(WAIT_MS);
    expect(t.bridge.waiting).toBe(true);
    t.advance(1);
    expect(t.bridge.waiting).toBe(false);
    t.receive({ requestId: 'request-1', status: 'earned' });
    expect(earned).toHaveBeenCalledTimes(1);
  });
  it('a new run clears the waiting pointer and any deferred result', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    t.bridge.onEarned = () => 'defer';
    t.bridge.requestRevive(ticket);
    t.bridge.newRun();
    expect(t.bridge.waiting).toBe(false);
    t.bridge.newRun();
    t.bridge.requestRevive(ticket);
    t.receive({ requestId: 'request-2', status: 'earned' });
    t.bridge.newRun();
    const earned = vi.fn(() => 'applied' as const);
    t.bridge.onEarned = earned;
    t.bridge.retryDeferred();
    expect(earned).not.toHaveBeenCalled();
  });
  it('survives a reload: fresh waiting kept, stale or host-less waiting cleared', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    t.bridge.requestRevive(ticket);
    const stored = t.store.get(ADS_KEY) ?? null;
    const fresh = setup({ stored });
    fresh.bridge.start();
    expect(fresh.bridge.waiting).toBe(true);
    expect(fresh.sent[0]).toMatchObject({ pendingRequestId: 'request-1' });
    fresh.receive(caps());
    const earned = vi.fn(() => 'applied' as const);
    fresh.bridge.onEarned = earned;
    fresh.receive({ requestId: 'request-1', status: 'earned' });
    expect(earned).toHaveBeenCalledTimes(1);
    const noHost = setup({ host: false, stored });
    noHost.bridge.start();
    expect(noHost.bridge.waiting).toBe(false);
    const stale = setup({
      stored: stored?.replace(
        '"waiting":{"id":"request-1","createdAt":1000}',
        '"waiting":{"id":"request-1","createdAt":-99000}',
      ),
    });
    stale.bridge.start();
    expect(stale.bridge.waiting).toBe(false);
  });
  it('bounds the ledger and resolved list', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    t.bridge.onEarned = () => 'ignored';
    for (let i = 1; i <= 60; i++) {
      t.bridge.requestRevive(ticket);
      t.bridge.newRun();
      if (i > 40) t.receive({ requestId: `request-${i}`, status: 'failed' });
    }
    const saved = JSON.parse(t.store.get(ADS_KEY) ?? '{}') as {
      order: string[];
      resolved: string[];
    };
    expect(saved.order.length).toBeLessThanOrEqual(20);
    expect(saved.resolved.length).toBe(20);
  });
  it('rolls back when posting fails and tolerates broken storage', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    t.win.GameHost = {
      postMessage: () => {
        throw new Error('gone');
      },
    };
    expect(t.bridge.requestRevive(ticket)).toBe(false);
    expect(t.bridge.waiting).toBe(false);
    const broken = setup({ stored: '{not json', throwOnSet: true });
    broken.bridge.start();
    broken.receive(caps());
    expect(broken.bridge.requestRevive(ticket)).toBe(true);
    const noWaiting = setup({ stored: '{"ledger":{},"order":[],"resolved":[]}' });
    noWaiting.bridge.start();
    expect(noWaiting.bridge.waiting).toBe(false);
    const odd = setup({ stored: '{"ledger":[]}' });
    odd.bridge.start();
    expect(odd.bridge.waiting).toBe(false);
  });
});

describe('defaults', () => {
  it('has safe no-op callbacks and can stop before starting', () => {
    const t = setup();
    t.bridge.stop();
    t.bridge.start();
    t.receive(caps());
    t.bridge.requestRevive(ticket);
    t.receive({ requestId: 'request-1', status: 'cancelled' });
    t.bridge.requestRevive(ticket);
    t.receive({ requestId: 'request-2', status: 'earned' });
    expect(t.bridge.waiting).toBe(false);
  });
});

describe('Play-again break', () => {
  it('requests one break and finishes it once with the host status', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    const done = vi.fn();
    expect(t.bridge.requestBreak(done)).toBe(true);
    expect(t.bridge.requestBreak(done)).toBe(false);
    expect(t.bridge.requestRevive(ticket)).toBe(false);
    expect(t.sent.at(-1)).toMatchObject({
      type: 'interstitial.break.request',
      placement: 'retry',
      bridgeToken: 'token',
    });
    t.receive({
      version: 1,
      type: 'interstitial.break.result',
      requestId: 'other',
      status: 'shown',
    });
    t.receive({
      version: 1,
      type: 'interstitial.break.result',
      requestId: 'request-1',
      status: 'odd',
    });
    t.receive({
      version: 2,
      type: 'interstitial.break.result',
      requestId: 'request-1',
      status: 'shown',
    });
    expect(done).not.toHaveBeenCalled();
    t.receive({
      version: 1,
      type: 'interstitial.break.result',
      requestId: 'request-1',
      status: 'cooldown',
    });
    t.receive({
      version: 1,
      type: 'interstitial.break.result',
      requestId: 'request-1',
      status: 'shown',
    });
    expect(done).toHaveBeenCalledExactlyOnceWith('cooldown');
    expect(t.bridge.breakPending).toBe(false);
  });
  it('times out as unavailable, and a new run cancels a pending break', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    const done = vi.fn();
    t.bridge.requestBreak(done);
    t.fireTimers();
    expect(done).toHaveBeenCalledWith('unavailable');
    expect(BREAK_MS).toBe(30_000);
    const later = vi.fn();
    t.bridge.requestBreak(later);
    t.bridge.newRun();
    t.fireTimers();
    t.receive({
      version: 1,
      type: 'interstitial.break.result',
      requestId: 'request-2',
      status: 'shown',
    });
    expect(later).not.toHaveBeenCalled();
  });
  it('is refused while a revive waits, and when posting fails', () => {
    const t = setup();
    t.bridge.start();
    t.receive(caps());
    t.bridge.requestRevive(ticket);
    expect(t.bridge.requestBreak(() => {})).toBe(false);
    t.bridge.newRun();
    t.win.GameHost = {
      postMessage: () => {
        throw new Error('gone');
      },
    };
    expect(t.bridge.requestBreak(() => {})).toBe(false);
    expect(t.bridge.breakPending).toBe(false);
  });
});

describe('browser environment', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('uses real timers and ids', () => {
    vi.useFakeTimers();
    const env = browserAdsEnv({ getItem: () => null, setItem: () => {} }, {});
    const tick = vi.fn();
    const stopEvery = env.every(10, tick);
    const stopAfter = env.after(5, tick);
    vi.advanceTimersByTime(10);
    expect(tick).toHaveBeenCalledTimes(2);
    stopEvery();
    stopAfter();
    expect(env.now()).toBeGreaterThan(0);
    expect(env.randomId()).toMatch(/^[0-9a-f-]{36}$/);
    vi.useRealTimers();
  });
  it('falls back without randomUUID (LAN HTTP)', () => {
    vi.stubGlobal('crypto', { getRandomValues: (b: Uint8Array) => b.fill(255) });
    expect(randomId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });
});
