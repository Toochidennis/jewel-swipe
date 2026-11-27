/**
 * CR-004 WU5: Magnet (§5.9). It pulls the nearest occupied row above it towards its anchor
 * with legal R02 slides: the left group first (x descending), then the right group
 * (x ascending), each on the evolving row. Expected values are derived by hand.
 */
import fc from 'fast-check';
import type { Bar, BarLength } from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { IMPLEMENTED_KINDS } from '../src/generator';
import { legalTargets } from '../src/slide';
import { effectPhase, pull } from '../src/special';
import { Transcript } from '../src/transcript';
import { readyBoard } from './helpers';

const bar = (id: number, x: number, y: number, length: BarLength): Bar => ({
  id,
  x,
  y,
  length,
  styleId: 0,
});
const magnet = (id: number, x: number, y: number, length: BarLength): Bar => ({
  ...bar(id, x, y, length),
  special: 'magnet',
});

describe('pull (§5.9)', () => {
  it('pulls the nearest occupied row above towards the anchor, left group first', () => {
    // anchor a = 3 + floor(1/2) = 3; rows 4 and 2 are occupied → r = 4
    const board = [bar(1, 0, 4, 1), bar(2, 6, 4, 2), bar(3, 0, 2, 2), bar(4, 0, 9, 1)];
    const r = pull(magnet(9, 3, 6, 2), board);
    expect(r.row).toBe(4);
    expect(r.anchorX).toBe(3);
    // A: limit 3, path clear → 0→3; B: limit 3, but cell 3 is now A's → stops at 4
    expect(r.moves).toEqual([
      { blockId: 1, fromX: 0, toX: 3 },
      { blockId: 2, fromX: 6, toX: 4 },
    ]);
    expect(r.board.find((b) => b.id === 1)?.x).toBe(3);
    expect(r.board.find((b) => b.id === 2)?.x).toBe(4);
    expect(r.board.find((b) => b.id === 3)?.x).toBe(0); // other rows untouched
  });

  it('a bar covering the anchor stays; others stop against their neighbours', () => {
    const board = [bar(1, 0, 3, 1), bar(2, 1, 3, 1), bar(3, 3, 3, 1), bar(4, 6, 3, 1)];
    const r = pull(magnet(9, 3, 7, 1), board);
    expect(r.moves).toEqual([
      { blockId: 2, fromX: 1, toX: 2 }, // left group, x descending
      { blockId: 1, fromX: 0, toX: 1 },
      { blockId: 4, fromX: 6, toX: 4 }, // right group: limit a = 3, but cell 3 is taken
    ]);
  });

  it('a long left bar stops with its right end on the anchor', () => {
    const r = pull(magnet(9, 5, 8, 2), [bar(1, 0, 6, 3)]);
    // a = 5; limit = 5 − 3 + 1 = 3
    expect(r.moves).toEqual([{ blockId: 1, fromX: 0, toX: 3 }]);
  });

  it('no row above (or y = 0) gives no row and no moves', () => {
    expect(pull(magnet(9, 0, 0, 2), [bar(1, 0, 5, 1)])).toMatchObject({ row: null, moves: [] });
    expect(pull(magnet(9, 0, 5, 2), [bar(1, 0, 7, 1)])).toMatchObject({ row: null, moves: [] });
  });

  it('a row already packed against the anchor gives zero moves', () => {
    expect(pull(magnet(9, 3, 6, 1), [bar(1, 2, 4, 2), bar(2, 4, 4, 1)]).moves).toEqual([]);
  });
});

describe('Magnet in the Effect Phase (§3.3 step d)', () => {
  const run = (cleared: Bar[], board: Bar[]) => {
    const t = new Transcript(1);
    t.clearWave(
      [9],
      cleared.map((b) => b.id),
      cleared.map((b) => ({ blockId: b.id, kind: 'magnet' as const })),
    );
    const before = t.events.length;
    const left = effectPhase(board, cleared, t);
    return { events: t.events.slice(before).map((e) => [e.type, e.payload]), left };
  };

  it('emits BarsPulled with row, anchor and moves; zero moves fizzles NO_TARGET', () => {
    const r = run([magnet(1, 3, 9, 2)], [bar(5, 0, 6, 1)]);
    expect(r.events).toEqual([
      ['SpecialActivated', { blockId: 1, kind: 'magnet', depth: 1, waveIndex: 1, byBlockId: null }],
      [
        'BarsPulled',
        {
          blockId: 1,
          depth: 1,
          waveIndex: 1,
          row: 6,
          anchorX: 3,
          moves: [{ blockId: 5, fromX: 0, toX: 3 }],
        },
      ],
    ]);
    expect(run([magnet(1, 3, 9, 2)], []).events.at(-1)).toEqual([
      'SpecialFizzled',
      { blockId: 1, kind: 'magnet', reason: 'NO_TARGET', depth: 1, waveIndex: 1 },
    ]);
  });

  it('several Magnets run in id order, each on the board the previous left; both resonate', () => {
    const r = run([magnet(1, 0, 9, 1), magnet(2, 7, 9, 1)], [bar(5, 3, 6, 2)]);
    // Magnet 1 (a = 0) pulls bar 5 to x0; Magnet 2 (a = 7) then pulls it to x6
    const pulls = r.events.filter(([type]) => type === 'BarsPulled').map(([, p]) => p);
    expect(pulls).toMatchObject([
      { blockId: 1, moves: [{ blockId: 5, fromX: 3, toX: 0 }] },
      { blockId: 2, moves: [{ blockId: 5, fromX: 0, toX: 6 }] },
    ]);
    expect(r.left).toEqual([bar(5, 6, 6, 2)]);
    expect(r.events.at(-2)).toEqual([
      'BonusAwarded',
      { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 },
    ]);
  });
});

describe('legality property (§11.2)', () => {
  it('every pull is a legal R02 slide on the evolving board, and row occupancy is kept', () => {
    fc.assert(
      fc.property(
        readyBoard,
        fc.integer({ min: 0, max: 7 }),
        fc.integer({ min: 0, max: 9 }),
        fc.integer({ min: 1, max: 4 }),
        (state, x, y, len) => {
          const length = Math.min(len, 8 - x) as BarLength;
          const r = pull(magnet(900, x, y, length), state.bars);
          let board = state.bars;
          for (const m of r.moves) {
            const moving = board.find((b) => b.id === m.blockId) as Bar;
            expect(moving.y).toBe(r.row);
            expect(legalTargets(board, moving)).toContain(m.toX);
            board = board.map((b) => (b.id === m.blockId ? { ...b, x: m.toX } : b));
          }
          expect(r.board).toEqual(board);
          const cells = (bs: readonly Bar[]) =>
            bs.filter((b) => b.y === r.row).reduce((n, b) => n + b.length, 0);
          expect(cells(r.board)).toBe(cells(state.bars));
        },
      ),
      { numRuns: 400 },
    );
  });
});

describe('the delivery slice grows (§12 WU5)', () => {
  it('decoration may now draw Magnets', () => {
    expect(IMPLEMENTED_KINDS).toContain('magnet');
    expect(IMPLEMENTED_KINDS).not.toContain('guardian');
  });
});
