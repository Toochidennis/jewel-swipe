/**
 * Checks for the pure helpers of the seed simulation (CR-004 §11.4). Run with
 * `npx vitest run --config tests/tools/vitest.config.ts tests/tools/sim-lib.task.ts`.
 */
import { describe, expect, it } from 'vitest';
import {
  bump,
  greedyChoice,
  mergeInto,
  msKey,
  percentile,
  runsToReach,
  unlockReach,
  type Histogram,
} from './sim-lib';

describe('histograms', () => {
  it('bump counts keys and mergeInto adds histograms', () => {
    const a: Histogram = {};
    bump(a, 3);
    bump(a, 3, 2);
    bump(a, 'x');
    expect(a).toEqual({ 3: 3, x: 1 });
    mergeInto(a, { 3: 1, 7: 4 });
    expect(a).toEqual({ 3: 4, 7: 4, x: 1 });
  });

  it('percentile is nearest-rank over numeric keys', () => {
    // values: 1, 2, 2, 2, 10 (n = 5)
    const h: Histogram = { 10: 1, 2: 3, 1: 1 };
    expect(percentile(h, 0.1)).toBe(1); // rank ceil(0.5) = 1
    expect(percentile(h, 0.5)).toBe(2); // rank 3
    expect(percentile(h, 0.9)).toBe(10); // rank ceil(4.5) = 5
    expect(percentile(h, 1)).toBe(10);
    expect(percentile({}, 0.5)).toBeNull();
  });

  it('msKey buckets milliseconds into 10 µs units, rounding up', () => {
    expect(msKey(0)).toBe(0);
    expect(msKey(0.001)).toBe(1);
    expect(msKey(0.01)).toBe(1);
    expect(msKey(1.234)).toBe(124);
  });
});

describe('greedy-1 choice (§11.4)', () => {
  it('maximises rows, then minimises height, then keeps canonical order', () => {
    expect(
      greedyChoice([
        { rows: 0, height: 2 },
        { rows: 1, height: 5 },
        { rows: 1, height: 4 },
        { rows: 1, height: 4 },
      ]),
    ).toBe(2);
    expect(greedyChoice([{ rows: 0, height: 3 }])).toBe(0);
    expect(() => greedyChoice([])).toThrow();
  });
});

describe('unlock reach (Risk 1)', () => {
  it('shares of runs whose effective unlock rows reach 3, 6, …, 27', () => {
    // rows cleared per run: 0, 4, 12, 30
    const rows: Histogram = { 0: 1, 4: 1, 12: 1, 30: 1 };
    const base0 = unlockReach(rows, 0);
    expect(Object.keys(base0)).toEqual(['3', '6', '9', '12', '15', '18', '21', '24', '27']);
    expect(base0[3]).toBe(0.75);
    expect(base0[6]).toBe(0.5);
    expect(base0[12]).toBe(0.5);
    expect(base0[15]).toBe(0.25);
    expect(base0[27]).toBe(0.25);
    expect(unlockReach(rows, 27)[27]).toBe(1);
    expect(unlockReach({}, 0)[3]).toBe(0);
  });

  it('runs needed to reach 27 at the median rows per run', () => {
    expect(runsToReach(27, 11, 0)).toBe(3);
    expect(runsToReach(27, 27, 0)).toBe(1);
    expect(runsToReach(27, 5, 27)).toBe(0);
    expect(runsToReach(27, 0, 0)).toBeNull();
  });
});
