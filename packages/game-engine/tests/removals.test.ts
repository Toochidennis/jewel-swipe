/**
 * CR-004 WU4: the removal kinds Beam, Nova, Comet, Drill and Prism (§5.2, 5.4–5.6, 5.8),
 * the Prism cap (§4.3), and an independent brute-force oracle over a cell grid (§11.2).
 * Hand-derived cases first; the oracle never calls the engine's targeting code.
 */
import fc from 'fast-check';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  type Bar,
  type BarLength,
  type SpecialKind,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { effectPhase, REMOVALS } from '../src/special';
import { Transcript } from '../src/transcript';
import { readyBoard } from './helpers';

const bar = (id: number, x: number, y: number, length: BarLength, styleId = 0): Bar => ({
  id,
  x,
  y,
  length,
  styleId,
});
const src = (kind: SpecialKind, x: number, y: number, length: BarLength): Bar => ({
  ...bar(900, x, y, length),
  special: kind,
});
const target = (kind: SpecialKind, special: Bar, board: readonly Bar[], prismCap = 4) => {
  const fn = REMOVALS[kind];
  if (fn === undefined) throw new Error(`${kind} has no targeting`);
  return fn(special, board, { prismCap });
};

describe('Beam (§5.2): upward band over the middle column(s), BEAM_RANGE 9 (to the top)', () => {
  it.each([
    [1, [3]],
    [2, [3, 4]],
    [3, [4]],
    [4, [4, 5]],
  ] as const)('length %i → columns %j (x0 = 3)', (length, columns) => {
    expect(target('beam', src('beam', 3, 9, length), []).area).toEqual({
      shape: 'beam',
      columns,
      rows: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      fallback: null,
    });
  });

  it.each([
    [0, []],
    [1, [0]],
    [2, [0, 1]],
    [4, [0, 1, 2, 3]],
    [6, [0, 1, 2, 3, 4, 5]],
  ] as const)('rows clip at the top: y = %i → %j', (y, rows) => {
    expect(target('beam', src('beam', 0, y, 1), []).area).toMatchObject({ rows });
  });

  it('removes whole bars with one cell in the band; nothing at or below the Beam', () => {
    const board = [
      bar(1, 0, 8, 4), // covers column 3 → hit
      bar(2, 4, 6, 4), // covers column 4 but not 3 → miss (length-1 Beam at x 3)
      bar(3, 3, 4, 1), // y 4 is inside y−1..y−9 = 0..8 → hit
      bar(4, 3, 9, 1), // below → miss
      bar(5, 2, 5, 2), // covers 3 at y 5 → hit
    ];
    expect(target('beam', src('beam', 3, 9, 1), board).targets).toEqual([1, 3, 5]);
  });

  it('reaches the top row from row 9 (owner decision 2026-11-29)', () => {
    expect(target('beam', src('beam', 0, 9, 1), [bar(1, 0, 0, 2)]).targets).toEqual([1]);
  });

  it('an empty band falls back to the one nearest bar (ADR-0023)', () => {
    // Beam at x 3, y 9, length 1: column 3 above is empty.
    const board = [
      bar(1, 0, 9, 2), // same row, gap 3-1 = 2 → distance 2
      bar(2, 5, 8, 2), // gap 5-3 = 2, dy 1 → 3
      bar(3, 4, 7, 1), // gap 1, dy 2 → 3
    ];
    expect(target('beam', src('beam', 3, 9, 1), board)).toEqual({
      area: { shape: 'beam', columns: [3], rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], fallback: 1 },
      targets: [1],
    });
  });

  it('fallback ties go to the higher bar, then the lower id', () => {
    // Beam at x 2..3 (length 2, columns 2, 3), y 5; the band holds nothing.
    const higher = [bar(7, 0, 4, 1), bar(4, 5, 6, 2)]; // gap 2, dy 1 → 3 each; y 4 wins
    expect(target('beam', src('beam', 2, 5, 2), higher).targets).toEqual([7]);
    const sameRow = [bar(9, 0, 5, 1), bar(6, 5, 5, 1)]; // gap 2 each, same row → id 6
    expect(target('beam', src('beam', 2, 5, 2), sameRow).targets).toEqual([6]);
  });

  it('y = 0 has no band: the fallback still finds a bar below', () => {
    expect(target('beam', src('beam', 3, 0, 1), [bar(1, 3, 4, 1)])).toEqual({
      area: { shape: 'beam', columns: [3], rows: [], fallback: 1 },
      targets: [1],
    });
  });

  it('only an empty board leaves the Beam without a target', () => {
    expect(target('beam', src('beam', 3, 9, 1), [])).toEqual({
      area: { shape: 'beam', columns: [3], rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], fallback: null },
      targets: [],
    });
  });
});

describe('Nova (§5.4): box one cell around the footprint', () => {
  it('interior box and overlap by one cell', () => {
    const board = [bar(1, 0, 4, 2), bar(2, 5, 5, 3), bar(3, 7, 6, 1), bar(4, 2, 2, 4)];
    const r = target('nova', src('nova', 2, 5, 2), board);
    expect(r.area).toEqual({ shape: 'box', xFrom: 1, xTo: 4, yFrom: 4, yTo: 6 });
    expect(r.targets).toEqual([1]); // bar 2 starts at x5 (outside); 3 at x7; 4 is row 2
  });

  it('clips at walls and at rows 0 and 9', () => {
    expect(target('nova', src('nova', 0, 0, 1), []).area).toEqual({
      shape: 'box',
      xFrom: 0,
      xTo: 1,
      yFrom: 0,
      yTo: 1,
    });
    expect(target('nova', src('nova', 6, 9, 2), []).area).toEqual({
      shape: 'box',
      xFrom: 5,
      xTo: 7,
      yFrom: 8,
      yTo: 9,
    });
  });

  it("at depth 2 the Nova's row neighbours are inside the box; a corner cell removes the bar", () => {
    const board = [bar(1, 0, 5, 2), bar(2, 4, 5, 3), bar(3, 4, 4, 1), bar(4, 6, 6, 2)];
    expect(target('nova', src('nova', 2, 5, 2), board).targets).toEqual([1, 2, 3]);
  });
});

describe('Comet (§5.5): strips the top row of the board', () => {
  it.each([
    ['above', 3],
    ['level with', 6],
    ['below', 8],
  ] as const)('the top row %s its own row', (_, top) => {
    const board = [bar(1, 0, top, 2), bar(2, 4, top, 1), bar(3, 0, 9, 4)];
    const r = target('comet', src('comet', 2, 6, 2), board);
    expect(r.area).toEqual({ shape: 'row', row: top });
    expect(r.targets).toEqual([1, 2]);
  });

  it('an empty board has no row and no targets', () => {
    expect(target('comet', src('comet', 0, 9, 4), [])).toEqual({
      area: { shape: 'row', row: null },
      targets: [],
    });
  });
});

describe('Drill (§5.6): the nearest bar below each column, else the nearest above', () => {
  it('per-column nearest, passing empty rows, deduplicated', () => {
    const board = [bar(1, 0, 6, 2), bar(2, 1, 9, 3), bar(3, 3, 8, 1)];
    const r = target('drill', src('drill', 0, 4, 4), board);
    expect(r.area).toEqual({
      shape: 'drill',
      columns: [0, 1, 2, 3],
      hits: [
        { column: 0, blockId: 1, row: 6 },
        { column: 1, blockId: 1, row: 6 },
        { column: 2, blockId: 2, row: 9 },
        { column: 3, blockId: 3, row: 8 },
      ],
      fallback: null,
    });
    expect(r.targets).toEqual([1, 2, 3]);
  });

  it('on row 9 nothing is below: each column bores up to its nearest bar above', () => {
    const board = [bar(1, 2, 8, 1), bar(2, 2, 5, 2), bar(3, 3, 3, 1)];
    expect(target('drill', src('drill', 2, 9, 2), board)).toEqual({
      area: {
        shape: 'drill',
        columns: [2, 3],
        hits: [
          { column: 2, blockId: 1, row: 8 },
          { column: 3, blockId: 2, row: 5 },
        ],
        fallback: null,
      },
      targets: [1, 2],
    });
  });

  it('the fallback is per column: below wins where it exists, empty rows are passed', () => {
    const board = [bar(1, 0, 7, 1), bar(2, 1, 2, 1), bar(3, 0, 1, 2)];
    expect(target('drill', src('drill', 0, 4, 2), board).area).toEqual({
      shape: 'drill',
      columns: [0, 1],
      hits: [
        { column: 0, blockId: 1, row: 7 },
        { column: 1, blockId: 2, row: 2 },
      ],
      fallback: null,
    });
  });

  it('a column with nothing above or below has no hit while another column hits', () => {
    const r = target('drill', src('drill', 4, 6, 2), [bar(1, 0, 9, 4), bar(2, 5, 2, 1)]);
    expect(r.area).toEqual({
      shape: 'drill',
      columns: [4, 5],
      hits: [
        { column: 4, blockId: null, row: null },
        { column: 5, blockId: 2, row: 2 },
      ],
      fallback: null,
    });
    expect(r.targets).toEqual([2]);
  });

  it('no column hits anything: the one nearest bar is the target (ADR-0023)', () => {
    // Drill at x 5, y 6: bar 1 covers 0..3 on row 9 → gap 2, dy 3 → 5; bar 2 gap 2, dy 2 → 4.
    expect(target('drill', src('drill', 5, 6, 1), [bar(1, 0, 9, 4), bar(2, 1, 4, 3)])).toEqual({
      area: {
        shape: 'drill',
        columns: [5],
        hits: [{ column: 5, blockId: null, row: null }],
        fallback: 2,
      },
      targets: [2],
    });
  });

  it('only an empty board leaves the Drill without a target', () => {
    expect(target('drill', src('drill', 5, 6, 1), [])).toEqual({
      area: {
        shape: 'drill',
        columns: [5],
        hits: [{ column: 5, blockId: null, row: null }],
        fallback: null,
      },
      targets: [],
    });
  });
});

describe('Prism (§5.8): the most common colour, topmost first, up to the cap', () => {
  it('ties go to the lowest styleId; topmost, then lowest id; cap 4', () => {
    const board = [
      bar(1, 0, 9, 1, 2),
      bar(2, 1, 9, 1, 2),
      bar(3, 2, 8, 1, 2),
      bar(4, 3, 7, 1, 2),
      bar(5, 4, 7, 1, 2),
      bar(6, 0, 8, 1, 1),
      bar(7, 1, 8, 1, 1),
      bar(8, 4, 9, 1, 1),
      bar(9, 5, 9, 1, 1),
      bar(10, 6, 9, 1, 1),
    ];
    const r = target('prism', src('prism', 0, 3, 2), board);
    // style 1 and 2 both have 5 bars → style 1; topmost: 6, 7 (y 8), then 8, 9 (y 9, by id)
    expect(r).toEqual({ area: { shape: 'style', styleId: 1, cap: 4 }, targets: [6, 7, 8, 9] });
    expect(target('prism', src('prism', 0, 3, 2), board, 6).targets).toEqual([6, 7, 8, 9, 10]);
  });

  it('an empty board fizzles with styleId null', () => {
    expect(target('prism', src('prism', 0, 3, 2), [])).toEqual({
      area: { shape: 'style', styleId: null, cap: 4 },
      targets: [],
    });
  });
});

describe('Prism cap inside the Effect Phase (§4.3)', () => {
  const sixOfStyle0 = [0, 1, 2, 3, 4, 5].map((x) => bar(10 + x, x, 2, 1));
  const run = (cleared: Bar[]) => {
    const t = new Transcript(1);
    t.clearWave(
      [9],
      cleared.map((b) => b.id),
      cleared.map((b) => ({ blockId: b.id, kind: b.special as SpecialKind })),
    );
    effectPhase(sixOfStyle0, cleared, t);
    return t.events.flatMap((e) =>
      e.type === 'SpecialTargeted' && e.payload.kind === 'prism' ? [e.payload] : [],
    );
  };

  it('4 alone, 6 with a Beam at the same depth, not raised by another Prism', () => {
    const prism = (id: number, x: number): Bar => ({ ...bar(id, x, 9, 1), special: 'prism' });
    expect(run([prism(1, 0)])[0]?.targetBarIds).toHaveLength(4);
    const beam: Bar = { ...bar(2, 7, 9, 1), special: 'beam' };
    expect(run([prism(1, 0), beam])[0]).toMatchObject({
      area: { cap: 6 },
      targetBarIds: [10, 11, 12, 13, 14, 15],
    });
    expect(run([prism(1, 0), prism(2, 1)]).map((p) => p.area)).toEqual([
      { shape: 'style', styleId: 0, cap: 4 },
      { shape: 'style', styleId: 0, cap: 4 },
    ]);
  });
});

describe('brute-force oracle (§11.2): targets reproduced from a cell grid', () => {
  /** cell → bar id, built independently of the engine. */
  const gridOf = (board: readonly Bar[]) => {
    const g = new Map<string, number>();
    for (const b of board) for (let c = b.x; c < b.x + b.length; c++) g.set(`${c},${b.y}`, b.id);
    return g;
  };
  const idsIn = (g: Map<string, number>, cells: [number, number][]) =>
    [
      ...new Set(
        cells.flatMap(([c, r]) => (g.has(`${c},${r}`) ? [g.get(`${c},${r}`) as number] : [])),
      ),
    ].sort((a, b) => a - b);
  const range = (a: number, b: number) =>
    a > b ? [] : Array.from({ length: b - a + 1 }, (_, i) => a + i);

  function oracle(kind: SpecialKind, s: Bar, board: readonly Bar[], cap: number): number[] {
    const g = gridOf(board);
    const x1 = s.x + s.length - 1;
    const cellsOf = (cols: number[], rows: number[]) =>
      cols.flatMap((c) => rows.map((r) => [c, r] as [number, number]));
    // ADR-0023: the one nearest bar by cell distance, higher then older on ties.
    const nearest = (): number[] => {
      let best: [number, number, number] | undefined;
      for (const [key, id] of g) {
        const [c, r] = key.split(',').map(Number) as [number, number];
        const d = Math.max(0, c - x1, s.x - c) + Math.abs(r - s.y);
        const better =
          best === undefined ||
          d < best[0] ||
          (d === best[0] && (r < best[1] || (r === best[1] && id < best[2])));
        if (better) best = [d, r, id];
      }
      return best === undefined ? [] : [best[2]];
    };
    if (kind === 'beam') {
      const mid = (s.x + x1) / 2;
      const cols = range(s.x, x1).filter((c) => Math.abs(c - mid) <= 0.5);
      const hits = idsIn(g, cellsOf(cols, range(Math.max(0, s.y - 9), s.y - 1)));
      return hits.length > 0 ? hits : nearest();
    }
    if (kind === 'nova') {
      return idsIn(
        g,
        cellsOf(
          range(Math.max(0, s.x - 1), Math.min(7, x1 + 1)),
          range(Math.max(0, s.y - 1), Math.min(9, s.y + 1)),
        ),
      );
    }
    if (kind === 'comet') {
      const top = range(0, BOARD_HEIGHT - 1).find((r) =>
        range(0, BOARD_WIDTH - 1).some((c) => g.has(`${c},${r}`)),
      );
      return top === undefined ? [] : idsIn(g, cellsOf(range(0, 7), [top]));
    }
    if (kind === 'drill') {
      const hits = idsIn(
        g,
        range(s.x, x1).flatMap((c) => {
          const r =
            range(s.y + 1, 9).find((row) => g.has(`${c},${row}`)) ??
            range(0, s.y - 1)
              .reverse()
              .find((row) => g.has(`${c},${row}`));
          return r === undefined ? [] : [[c, r] as [number, number]];
        }),
      );
      return hits.length > 0 ? hits : nearest();
    }
    // prism
    const byStyle = [0, 1, 2, 3, 4].map((st) => board.filter((b) => b.styleId === st));
    const best = byStyle.reduce((a, b) => (b.length > a.length ? b : a));
    return [...best]
      .sort((a, b) => a.y - b.y || a.id - b.id)
      .slice(0, cap)
      .map((b) => b.id)
      .sort((a, b) => a - b);
  }

  const removal = fc.constantFrom<SpecialKind>('beam', 'nova', 'comet', 'drill', 'prism');
  it('matches the engine on random stable boards, sources and caps', () => {
    fc.assert(
      fc.property(
        readyBoard,
        removal,
        fc.integer({ min: 0, max: 7 }),
        fc.integer({ min: 0, max: 9 }),
        fc.integer({ min: 1, max: 4 }),
        fc.constantFrom(4, 6),
        fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 80, maxLength: 80 }),
        (state, kind, x, y, len, cap, styles) => {
          const length = Math.min(len, 8 - x) as BarLength;
          const board = state.bars.map((b, i) => ({ ...b, styleId: styles[i] as number }));
          const s = { ...src(kind, x, y, length) };
          expect(target(kind, s, board, cap).targets).toEqual(oracle(kind, s, board, cap));
        },
      ),
      { numRuns: 400 },
    );
  });
});
