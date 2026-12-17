/**
 * Deadlock analysis (audit C-07, ADR-0009) — exhaustive bounded evidence.
 *
 * Uses a small TEST-ONLY oracle of the move-legality rule in
 * 02_CANONICAL_RULES_V2.md R02. It is not engine code and implements no gravity,
 * clearing or insertion.
 *
 * Bound: every possible 8-cell row (all ways to tile 8 cells with empty cells and
 * bars of length 1–4). Legality in R02 depends only on the moving bar's own row,
 * so per-row results compose to whole boards (see DEADLOCK_ANALYSIS.md §2).
 */
import { describe, expect, it } from 'vitest';

const W = 8;
type Item = { kind: 'empty' } | { kind: 'bar'; length: 1 | 2 | 3 | 4 };
interface RowBar {
  x: number;
  length: number;
}

/** All tilings of `width` cells by empty cells and bars of length 1–4. */
function allRows(width: number): Item[][] {
  if (width === 0) return [[]];
  const rows: Item[][] = [];
  for (const rest of allRows(width - 1)) rows.push([{ kind: 'empty' }, ...rest]);
  for (const length of [1, 2, 3, 4] as const) {
    if (length > width) continue;
    for (const rest of allRows(width - length)) rows.push([{ kind: 'bar', length }, ...rest]);
  }
  return rows;
}

function barsOf(row: Item[]): RowBar[] {
  const bars: RowBar[] = [];
  let x = 0;
  for (const item of row) {
    if (item.kind === 'bar') {
      bars.push({ x, length: item.length });
      x += item.length;
    } else {
      x += 1;
    }
  }
  return bars;
}

/** R02: newX in [0, W-length], newX != x, whole swept path free of other bars. */
function legalTargets(bars: RowBar[], index: number): number[] {
  const bar = bars[index];
  if (bar === undefined) return [];
  const occupied = new Set<number>();
  bars.forEach((b, i) => {
    if (i !== index) for (let c = b.x; c < b.x + b.length; c++) occupied.add(c);
  });
  const targets: number[] = [];
  for (let newX = 0; newX <= W - bar.length; newX++) {
    if (newX === bar.x) continue;
    const from = Math.min(bar.x, newX);
    const to = Math.max(bar.x, newX) + bar.length - 1;
    let free = true;
    for (let c = from; c <= to; c++) if (occupied.has(c)) free = false;
    if (free) targets.push(newX);
  }
  return targets;
}

function legalSlideCount(row: Item[]): number {
  const bars = barsOf(row);
  return bars.reduce((sum, _, i) => sum + legalTargets(bars, i).length, 0);
}

const emptyCells = (row: Item[]) => row.filter((i) => i.kind === 'empty').length;
const barCount = (row: Item[]) => row.filter((i) => i.kind === 'bar').length;

/** 03 C / 02 R06 incoming-row grammar: 1–3 empty cells, at least one bar of length 1 or 2. */
const isGrammarRow = (row: Item[]) =>
  emptyCells(row) >= 1 &&
  emptyCells(row) <= 3 &&
  row.some((i) => i.kind === 'bar' && i.length <= 2);

const rows = allRows(W);

describe('deadlock analysis (C-07): exhaustive over all 8-cell rows', () => {
  it('enumerates every tiling of an 8-cell row', () => {
    // Independent count of tilings by parts {empty:1, bar:1, bar:2, bar:3, bar:4}:
    // t(n) = 2t(n-1) + t(n-2) + t(n-3) + t(n-4), t(0) = 1  =>  t(8) = 1532
    const t = [1];
    for (let n = 1; n <= W; n++) {
      t[n] = 2 * (t[n - 1] ?? 0) + (t[n - 2] ?? 0) + (t[n - 3] ?? 0) + (t[n - 4] ?? 0);
    }
    expect(t[W]).toBe(1532);
    expect(rows.length).toBe(t[W]);
    expect(new Set(rows.map((r) => JSON.stringify(r))).size).toBe(rows.length);
  });

  it('matches every count published in DEADLOCK_ANALYSIS.md §3', () => {
    const full = rows.filter((r) => emptyCells(r) === 0);
    const empty = rows.filter((r) => barCount(r) === 0);
    const mixed = rows.filter((r) => barCount(r) > 0 && emptyCells(r) > 0);
    const stuck = rows.filter((r) => legalSlideCount(r) === 0);
    expect({
      total: rows.length,
      full: full.length,
      empty: empty.length,
      mixed: mixed.length,
      grammar: rows.filter(isGrammarRow).length,
      zeroSlides: stuck.length,
      mixedZeroSlides: mixed.filter((r) => legalSlideCount(r) === 0).length,
    }).toEqual({
      total: 1532,
      full: 108,
      empty: 1,
      mixed: 1423,
      grammar: 1039,
      zeroSlides: 109,
      mixedZeroSlides: 0,
    });
  });

  it('LEMMA: every row with at least one bar and one empty cell has a legal slide', () => {
    const counterexamples = rows.filter(
      (r) => barCount(r) > 0 && emptyCells(r) > 0 && legalSlideCount(r) === 0,
    );
    expect(counterexamples).toEqual([]);
  });

  it('only rows with no bars, or with no empty cell (full rows), have zero legal slides', () => {
    const stuck = rows.filter((r) => legalSlideCount(r) === 0);
    expect(stuck.every((r) => barCount(r) === 0 || emptyCells(r) === 0)).toBe(true);
    // exactly: the all-empty row, plus every full tiling
    const full = rows.filter((r) => emptyCells(r) === 0).length;
    expect(stuck.length).toBe(1 + full);
  });

  it('every grammar-valid incoming row has a legal slide (an Advance on an empty board cannot leave a deadlock)', () => {
    const incoming = rows.filter(isGrammarRow);
    expect(incoming.length).toBeGreaterThan(0);
    expect(incoming.filter((r) => legalSlideCount(r) === 0)).toEqual([]);
  });

  it('the 1-cell witness: a bar next to an empty cell can always move into it', () => {
    for (const row of rows.filter((r) => barCount(r) > 0 && emptyCells(r) > 0)) {
      const bars = barsOf(row);
      const hasAdjacentMove = bars.some((b, i) => {
        const t = legalTargets(bars, i);
        return t.includes(b.x - 1) || t.includes(b.x + 1);
      });
      expect(hasAdjacentMove).toBe(true);
    }
  });
});
