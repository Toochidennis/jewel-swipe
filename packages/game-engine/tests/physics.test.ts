/**
 * Gravity and clearing (02 R04, R05; spec 11 PHY-01..04, CLR-03). These test the internal
 * physics on hand-built bar lists; expected results are derived by hand from the canon.
 */
import type { Bar, BarLength } from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { fall, fullRows, GravityLimitError, settle } from '../src/physics';
import { Transcript } from '../src/transcript';

const bar = (id: number, x: number, y: number, length: BarLength): Bar => ({
  id,
  x,
  y,
  length,
  styleId: 0,
});
const ticks = (t: Transcript) =>
  t.events.flatMap((e) =>
    e.type === 'BarsFell'
      ? [
          {
            tick: e.payload.tickNumber,
            moves: e.payload.moves.map((m) => [m.blockId, m.fromY, m.toY]),
          },
        ]
      : [],
  );

describe('PHY-01: one supporting cell holds a whole bar (02 R04 partial support)', () => {
  it('a 3-bar resting on a single cell of another bar does not fall', () => {
    const t = new Transcript(1);
    const bars = [bar(1, 0, 9, 4), bar(2, 3, 8, 3)];
    expect(fall(bars, t)).toEqual(bars);
    expect(t.events).toEqual([]);
  });
});

describe('PHY-02: an unsupported bar falls until its first support or the floor', () => {
  it('falls one row per tick and stops on the first supporting cell', () => {
    const t = new Transcript(1);
    const after = fall([bar(1, 1, 9, 1), bar(2, 0, 4, 2)], t);
    expect(after).toEqual([bar(1, 1, 9, 1), bar(2, 0, 8, 2)]);
    expect(ticks(t)).toEqual([4, 5, 6, 7].map((y, i) => ({ tick: i + 1, moves: [[2, y, y + 1]] })));
  });

  it('falls to the floor when nothing is below it', () => {
    const t = new Transcript(1);
    expect(fall([bar(1, 5, 6, 3)], t)).toEqual([bar(1, 5, 9, 3)]);
  });
});

describe('PHY-03: independent unsupported bars fall together in one synchronous tick', () => {
  it('moves both one row per tick, listed by ascending id', () => {
    const t = new Transcript(1);
    fall([bar(1, 0, 7, 1), bar(2, 5, 7, 2)], t);
    expect(ticks(t)).toEqual([
      {
        tick: 1,
        moves: [
          [1, 7, 8],
          [2, 7, 8],
        ],
      },
      {
        tick: 2,
        moves: [
          [1, 8, 9],
          [2, 8, 9],
        ],
      },
    ]);
  });
});

describe('PHY-04: a bar may not move into a cell vacated in the same tick (tick-start snapshot)', () => {
  it('the upper bar of a stack waits one tick for the lower bar', () => {
    const t = new Transcript(1);
    const after = fall([bar(1, 2, 7, 2), bar(2, 2, 6, 2)], t);
    expect(ticks(t)).toEqual([
      { tick: 1, moves: [[1, 7, 8]] },
      {
        tick: 2,
        moves: [
          [1, 8, 9],
          [2, 6, 7],
        ],
      },
      { tick: 3, moves: [[2, 7, 8]] },
    ]);
    expect(after).toEqual([bar(1, 2, 9, 2), bar(2, 2, 8, 2)]);
  });
});

describe('gravity never changes x, length or id (02 R04) and must terminate', () => {
  it('keeps every field but y', () => {
    const t = new Transcript(1);
    const before = [bar(7, 3, 2, 4), bar(9, 0, 0, 1)];
    const after = fall(before, t);
    expect(after.map(({ id, x, length }) => [id, x, length])).toEqual([
      [7, 3, 4],
      [9, 0, 1],
    ]);
  });

  it('throws GravityLimitError when the tick limit is exceeded (endless-loop assertion)', () => {
    expect(() => fall([bar(1, 0, 0, 1)], new Transcript(1), 3)).toThrow(GravityLimitError);
  });
});

describe('full rows and waves (02 R05)', () => {
  it('detects every full row regardless of how many bars fill it', () => {
    expect(fullRows([bar(1, 0, 9, 4), bar(2, 4, 9, 4), bar(3, 0, 8, 1)])).toEqual([9]);
  });

  it('CLR-03: two full rows in the same stable state clear as one wave', () => {
    const t = new Transcript(1);
    const after = settle([bar(1, 0, 9, 4), bar(2, 4, 9, 4), bar(3, 0, 8, 4), bar(4, 4, 8, 4)], t);
    expect(after).toEqual([]);
    expect(t.events.map((e) => [e.type, e.payload])).toEqual([
      [
        'RowsCleared',
        {
          waveIndex: 1,
          rowIndices: [8, 9],
          removedBarIds: [1, 2, 3, 4],
          pointsAwarded: 16,
          specials: [],
        },
      ],
      ['ScoreChanged', { from: 0, to: 16, delta: 16 }],
    ]);
  });

  it('clears, lets gravity settle, then clears again (cascade, 02 R05)', () => {
    // Row 9: bars 1 (x0-3) and 2 (x4-6), gap at x7. Row 8 is full: bar 3 (x0-3) and bar 4
    // (x4-7, overhanging the gap). Bar 5 (x7, y7) rests on bar 4's overhang.
    // Wave 1 clears row 8; bar 5 then falls two rows into the gap and row 9 clears as wave 2.
    const t = new Transcript(1);
    const after = settle(
      [bar(1, 0, 9, 4), bar(2, 4, 9, 3), bar(3, 0, 8, 4), bar(4, 4, 8, 4), bar(5, 7, 7, 1)],
      t,
    );
    expect(t.events.map((e) => [e.type, e.payload])).toEqual([
      [
        'RowsCleared',
        { waveIndex: 1, rowIndices: [8], removedBarIds: [3, 4], pointsAwarded: 8, specials: [] },
      ],
      ['ScoreChanged', { from: 0, to: 8, delta: 8 }],
      ['BarsFell', { tickNumber: 1, moves: [{ blockId: 5, fromY: 7, toY: 8 }] }],
      ['BarsFell', { tickNumber: 2, moves: [{ blockId: 5, fromY: 8, toY: 9 }] }],
      [
        'RowsCleared',
        {
          waveIndex: 2,
          rowIndices: [9],
          removedBarIds: [1, 2, 5],
          pointsAwarded: 24,
          specials: [],
        },
      ],
      ['ScoreChanged', { from: 8, to: 32, delta: 24 }],
    ]);
    expect(after).toEqual([]);
  });
});
