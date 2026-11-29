/**
 * Pure helpers for the seed simulation (CR-004 §11.4). No engine or contract imports, so
 * the file is copied unchanged into the 2.1 baseline worktree.
 */

export type Histogram = Record<string, number>;

export const bump = (h: Histogram, key: string | number, by = 1): void => {
  h[key] = (h[key] ?? 0) + by;
};

export const mergeInto = (into: Histogram, from: Histogram): void => {
  for (const [key, n] of Object.entries(from)) bump(into, key, n);
};

/** Nearest-rank percentile (0 < p ≤ 1) of a histogram with numeric keys; null when empty. */
export function percentile(h: Histogram, p: number): number | null {
  const entries = Object.entries(h)
    .map(([k, n]) => [Number(k), n] as const)
    .sort((a, b) => a[0] - b[0]);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return null;
  const rank = Math.max(1, Math.ceil(p * total));
  let seen = 0;
  for (const [value, n] of entries) {
    seen += n;
    if (seen >= rank) return value;
  }
  return null;
}

/** Timing key: milliseconds in 10 µs units, rounded up (key / 100 = ms). */
export const msKey = (ms: number): number => Math.ceil(Math.round(ms * 1e6) / 1e4);

/**
 * Greedy-1 (§11.4): the index of the move with the most rows cleared, then the lowest stack
 * height, then the first in canonical (enumeration) order.
 */
export function greedyChoice(outcomes: readonly { rows: number; height: number }[]): number {
  if (outcomes.length === 0) throw new Error('greedyChoice: no moves');
  let best = 0;
  outcomes.forEach((o, i) => {
    const b = outcomes[best] as { rows: number; height: number };
    if (o.rows > b.rows || (o.rows === b.rows && o.height < b.height)) best = i;
  });
  return best;
}

export const UNLOCK_STEP = 3;
export const UNLOCK_MAX = 27;

/**
 * Share of runs whose effective unlock rows min(27, base + rows cleared) reach each
 * threshold 3, 6, …, 27 (ADR-0020), from a histogram of rows cleared per run.
 */
export function unlockReach(rowsPerRun: Histogram, base: number): Record<number, number> {
  const total = Object.values(rowsPerRun).reduce((a, b) => a + b, 0);
  const reach: Record<number, number> = {};
  for (let t = UNLOCK_STEP; t <= UNLOCK_MAX; t += UNLOCK_STEP) {
    let n = 0;
    for (const [rows, count] of Object.entries(rowsPerRun))
      if (Math.min(UNLOCK_MAX, base + Number(rows)) >= t) n += count;
    reach[t] = total === 0 ? 0 : n / total;
  }
  return reach;
}

/** Runs needed to reach `target` unlock rows with kept unlocks at `rowsPerRun` per run. */
export function runsToReach(target: number, rowsPerRun: number, base: number): number | null {
  if (base >= target) return 0;
  if (rowsPerRun <= 0) return null;
  return Math.ceil((target - base) / rowsPerRun);
}
