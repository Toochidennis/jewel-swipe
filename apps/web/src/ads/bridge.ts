/**
 * LinkSkool host bridge (CR-005 §3), ported from Number Merge's v1 protocol. The game posts
 * JSON to `GameHost.postMessage`; the host calls `PrismlineHost.receive`. The bridge never
 * decides a gameplay outcome: an earned result is handed to `onEarned`, which submits the
 * engine's Revive. Framework-free; every side effect goes through `AdsEnv` for tests.
 */
export type RewardStatus = 'earned' | 'cancelled' | 'failed' | 'unavailable';
export type BreakStatus = 'shown' | 'cooldown' | 'busy' | 'failed' | 'unavailable';
export interface ReviveTicket {
  readonly runId: string;
  readonly turnNumber: number;
}
/** What `onEarned` did: applied the revive, must wait (playback running), or not applicable. */
export type EarnedOutcome = 'applied' | 'defer' | 'ignored';

export interface HostWindow {
  GameHost?: { postMessage(message: string): void };
  PrismlineHost?: { receive(value: unknown): void };
}
export interface AdsEnv {
  readonly window: HostWindow;
  readonly storage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
  now(): number;
  every(ms: number, fn: () => void): () => void;
  after(ms: number, fn: () => void): () => void;
  randomId(): string;
}

interface Entry extends ReviveTicket {
  readonly createdAt: number;
}
interface Saved {
  ledger: Record<string, Entry>;
  order: string[];
  resolved: string[];
  waiting: { id: string; createdAt: number } | null;
}
interface Capabilities {
  enabled: boolean;
  bridgeToken: string;
  placements: string[];
  interstitialBreaks: boolean;
}

export const ADS_KEY = 'prismline.ads.v1';
export const WAIT_MS = 90_000;
export const BREAK_MS = 30_000;
const LEDGER_MAX = 20;
const RESOLVED_MAX = 50;
const REWARD_STATUSES: readonly string[] = ['earned', 'cancelled', 'failed', 'unavailable'];
const BREAK_STATUSES: readonly string[] = ['shown', 'cooldown', 'busy', 'failed', 'unavailable'];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export class AdsBridge {
  onEarned: (ticket: ReviveTicket) => EarnedOutcome = () => 'ignored';
  onNotEarned: () => void = () => {};
  private readonly listeners = new Set<() => void>();
  private caps: Capabilities | null = null;
  private saved: Saved = { ledger: {}, order: [], resolved: [], waiting: null };
  private deferred: string[] = [];
  private currentBreak: {
    id: string;
    done: (status: BreakStatus) => void;
    cancel: () => void;
  } | null = null;
  private stopTimer: () => void = () => {};

  constructor(private readonly env: AdsEnv) {}

  get reviveAvailable(): boolean {
    return this.hasHost && !!this.caps?.enabled && this.caps.placements.includes('run_revive');
  }
  get breaksAvailable(): boolean {
    return this.hasHost && !!this.caps?.interstitialBreaks;
  }
  get waiting(): boolean {
    return this.saved.waiting !== null;
  }
  get breakPending(): boolean {
    return this.currentBreak !== null;
  }
  private get hasHost(): boolean {
    return typeof this.env.window.GameHost?.postMessage === 'function';
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  start(): void {
    this.load();
    const waiting = this.saved.waiting;
    if (waiting && (!this.hasHost || this.env.now() - waiting.createdAt > WAIT_MS)) {
      this.saved.waiting = null;
      this.save();
    }
    this.env.window.PrismlineHost = { receive: (value) => this.receive(value) };
    this.sendReady();
    this.stopTimer = this.env.every(1000, () => this.tick());
  }

  stop(): void {
    this.stopTimer();
    delete this.env.window.PrismlineHost;
  }

  /** Asks the host for a rewarded second chance for this game-over run. */
  requestRevive(ticket: ReviveTicket): boolean {
    if (!this.reviveAvailable || this.waiting || this.breakPending) return false;
    const id = this.env.randomId();
    const createdAt = this.env.now();
    this.saved.ledger[id] = { runId: ticket.runId, turnNumber: ticket.turnNumber, createdAt };
    this.saved.order = [...this.saved.order, id].slice(-LEDGER_MAX);
    this.keepLedger();
    this.saved.waiting = { id, createdAt };
    this.save();
    if (
      !this.post({
        version: 1,
        type: 'rewarded.request',
        requestId: id,
        createdAt,
        placement: 'run_revive',
      })
    ) {
      this.saved.waiting = null;
      this.save();
      return false;
    }
    this.changed();
    return true;
  }

  /** Asks the host for a Play-again interstitial; `done` runs once with its status. */
  requestBreak(done: (status: BreakStatus) => void): boolean {
    if (!this.breaksAvailable || this.breakPending || this.waiting) return false;
    const id = this.env.randomId();
    const cancel = this.env.after(BREAK_MS, () => this.finishBreak(id, 'unavailable'));
    this.currentBreak = { id, done, cancel };
    const sent = this.post({
      version: 1,
      type: 'interstitial.break.request',
      requestId: id,
      createdAt: this.env.now(),
      placement: 'retry',
    });
    if (!sent) {
      this.cancelBreak();
      return false;
    }
    this.changed();
    return true;
  }

  /** Forgets the current break: its result or timeout can no longer start a run. */
  cancelBreak(): void {
    this.currentBreak?.cancel();
    this.currentBreak = null;
  }

  /** A new run started by any path (CR-005 §3, §4). */
  newRun(): void {
    this.cancelBreak();
    this.deferred = [];
    if (this.saved.waiting) {
      this.saved.waiting = null;
      this.save();
    }
    this.changed();
  }

  /** Re-offers earned results that arrived while playback was running. */
  retryDeferred(): void {
    const ids = this.deferred;
    this.deferred = [];
    for (const id of ids) this.applyResult(id, 'earned');
  }

  private receive(value: unknown): void {
    if (!isRecord(value)) return;
    if (value.type === 'rewarded.capabilities') this.readCapabilities(value);
    else if (value.type === 'interstitial.break.result') {
      const status = value.status;
      if (value.version === 1 && typeof status === 'string' && BREAK_STATUSES.includes(status))
        this.finishBreak(value.requestId, status as BreakStatus);
    } else if (
      typeof value.requestId === 'string' &&
      REWARD_STATUSES.includes(String(value.status))
    )
      this.applyResult(value.requestId, value.status as RewardStatus);
  }

  private readCapabilities(v: Record<string, unknown>): void {
    const placements = v.placements;
    if (
      v.version !== 1 ||
      typeof v.enabled !== 'boolean' ||
      typeof v.bridgeToken !== 'string' ||
      !v.bridgeToken ||
      !Array.isArray(placements) ||
      !placements.every((p) => typeof p === 'string')
    )
      return;
    this.caps = {
      enabled: v.enabled,
      bridgeToken: v.bridgeToken,
      placements: placements as string[],
      interstitialBreaks: v.interstitialBreaks === true,
    };
    this.changed();
  }

  private finishBreak(id: unknown, status: BreakStatus): void {
    const current = this.currentBreak;
    if (!current || current.id !== id) return;
    this.cancelBreak();
    current.done(status);
    this.changed();
  }

  private applyResult(id: string, status: RewardStatus): void {
    if (this.saved.resolved.includes(id) || !Object.hasOwn(this.saved.ledger, id)) {
      this.ack(id);
      return;
    }
    if (this.saved.waiting?.id === id) this.saved.waiting = null;
    const entry = this.saved.ledger[id] as Entry;
    if (status === 'earned') {
      if (this.onEarned(entry) === 'defer') {
        this.deferred.push(id);
        this.save();
        this.changed();
        return;
      }
    } else this.onNotEarned();
    this.saved.order = this.saved.order.filter((x) => x !== id);
    this.keepLedger();
    this.saved.resolved = [...this.saved.resolved, id].slice(-RESOLVED_MAX);
    this.save();
    this.ack(id);
    this.changed();
  }

  private tick(): void {
    if (!this.caps && this.hasHost) this.sendReady();
    const waiting = this.saved.waiting;
    if (waiting && this.env.now() - waiting.createdAt > WAIT_MS) {
      this.saved.waiting = null;
      this.save();
      this.changed();
    }
  }

  private sendReady(): void {
    this.post({
      version: 1,
      type: 'rewarded.ready',
      pendingRequestId: this.saved.waiting?.id ?? null,
      pendingBreakRequestId: null,
    });
  }

  private ack(requestId: string): void {
    this.post({ version: 1, type: 'rewarded.ack', requestId });
  }

  /** Posts with the current bridge token; false when there is no host or posting throws. */
  private post(message: Record<string, unknown>): boolean {
    const host = this.env.window.GameHost;
    if (!host) return false;
    try {
      host.postMessage(JSON.stringify({ ...message, bridgeToken: this.caps?.bridgeToken }));
      return true;
    } catch {
      return false;
    }
  }

  /** Drops ledger entries that are no longer in `order`. */
  private keepLedger(): void {
    const keep = new Set(this.saved.order);
    this.saved.ledger = Object.fromEntries(
      Object.entries(this.saved.ledger).filter(([key]) => keep.has(key)),
    );
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  private load(): void {
    try {
      const data: unknown = JSON.parse(this.env.storage.getItem(ADS_KEY) ?? 'null');
      if (
        isRecord(data) &&
        isRecord(data.ledger) &&
        Array.isArray(data.order) &&
        Array.isArray(data.resolved)
      )
        this.saved = {
          ...(data as unknown as Saved),
          waiting:
            isRecord(data.waiting) &&
            typeof data.waiting.id === 'string' &&
            typeof data.waiting.createdAt === 'number'
              ? { id: data.waiting.id, createdAt: data.waiting.createdAt }
              : null,
        };
    } catch {
      /* A damaged record starts fresh; the host replays unacknowledged results. */
    }
  }

  private save(): void {
    try {
      this.env.storage.setItem(ADS_KEY, JSON.stringify(this.saved));
    } catch {
      /* Storage is optional; the in-memory ledger still applies results once. */
    }
  }
}

/** The production environment: real window, storage and timers. */
export function browserAdsEnv(storage: AdsEnv['storage'], win: HostWindow): AdsEnv {
  return {
    window: win,
    storage,
    now: () => Date.now(),
    every: (ms, fn) => {
      const id = setInterval(fn, ms);
      return () => clearInterval(id);
    },
    after: (ms, fn) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
    randomId,
  };
}

/** A UUID v4. LAN HTTP is not a secure context, so `randomUUID` may be missing (Number Merge). */
export function randomId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] as number) & 15) | 64;
  b[8] = ((b[8] as number) & 63) | 128;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
