/**
 * Seeded incoming-row generator (03 C–D; owner-approved rules ADR-0014; spec 11 RNG-02/04/05).
 */
import fc from 'fast-check';
import { canonicalJson, validateRowDefinition, type LegalMove } from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import {
  createEngine,
  drawCandidates,
  drawRow,
  evaluateCandidate,
  GENERATOR,
  sampleMoves,
  seededPreviewSource,
  selectCandidate,
  type Evaluation,
} from '../src/index';
import { seedPrng } from '../src/prng';
import { r12State, stateWith, submit } from './helpers';

const anySeed = fc.integer({ min: 0, max: 0xffffffff });

describe('row construction: gaps then bars (ADR-0014)', () => {
  it('every accepted row satisfies the incoming-row grammar and the PRNG advances', () => {
    fc.assert(
      fc.property(anySeed, (seed) => {
        const start = seedPrng(seed);
        const [row, next] = drawRow(start);
        expect(next).not.toEqual(start);
        if (row !== null) {
          expect(
            validateRowDefinition({ previewId: 1, bars: row.map((s) => ({ ...s, styleId: 0 })) }),
          ).toMatchObject({ ok: true });
        }
      }),
    );
  });

  it('is deterministic for a given PRNG state', () => {
    fc.assert(
      fc.property(anySeed, (seed) => {
        expect(drawRow(seedPrng(seed))).toEqual(drawRow(seedPrng(seed)));
      }),
    );
  });

  it('candidates are distinct, grammar-valid, at most 24, and deterministic', () => {
    fc.assert(
      fc.property(anySeed, (seed) => {
        const [candidates, next] = drawCandidates(seedPrng(seed));
        expect(candidates.length).toBeGreaterThan(0);
        expect(candidates.length).toBeLessThanOrEqual(GENERATOR.candidates);
        expect(new Set(candidates.map((c) => c.signature)).size).toBe(candidates.length);
        expect(drawCandidates(seedPrng(seed))).toEqual([candidates, next]);
      }),
      { numRuns: 50 },
    );
  });
});

describe('move sampling (ADR-0014: all moves, or 12 evenly spaced in canonical order)', () => {
  const moves = (n: number): LegalMove[] =>
    Array.from({ length: n }, (_, i) => ({ blockId: 1, targetX: i }));

  it('keeps all moves when there are at most 12', () => {
    expect(sampleMoves(moves(12))).toEqual(moves(12));
    expect(sampleMoves([])).toEqual([]);
  });

  it('takes indices floor(k·N/12) when there are more than 12', () => {
    expect(sampleMoves(moves(30)).map((m) => m.targetX)).toEqual([
      0, 2, 5, 7, 10, 12, 15, 17, 20, 22, 25, 27,
    ]);
  });
});

describe('candidate evaluation (03 D.3–D.4; ADR-0014)', () => {
  it('hand example: one 1-bar at x0, candidate with its only gap at x3', () => {
    // 7 legal slides (x1..7). Only the slide to x3 drops the bar into the gap: the row clears
    // and the board empties (danger 0, 0 cells). Every other slide leaves the bar resting on
    // the new row at y8 (danger 2).
    const bars = stateWith([[0, 9, 1]]).bars;
    const evaluation = evaluateCandidate(bars, [
      { x: 0, length: 2 },
      { x: 2, length: 1 },
      { x: 4, length: 4 },
    ]);
    expect(evaluation).toEqual({
      signature: '0:2,2:1,4:4',
      survivable: 7,
      clearing: 1,
      danger: [0, 0],
    });
  });

  it('a deadlocked (empty) board simulates Advance Row instead', () => {
    const evaluation = evaluateCandidate(
      [],
      [
        { x: 0, length: 2 },
        { x: 3, length: 4 },
      ],
    );
    expect(evaluation).toEqual({
      signature: '0:2,3:4',
      survivable: 1,
      clearing: 0,
      danger: [1, 6],
    });
  });

  it('a choice that ends the run is not survivable', () => {
    // rows y9..1 each hold a 4-bar at x0 and a 3-bar at x4 (gap x7). The only moves slide a
    // 3-bar to x5: nothing falls, nothing clears, so the shift always puts the top row on y0.
    const stack = stateWith(
      [9, 8, 7, 6, 5, 4, 3, 2, 1].flatMap((y) => [[0, y, 4] as const, [4, y, 3] as const]),
    ).bars;
    const evaluation = evaluateCandidate(stack, [
      { x: 0, length: 2 },
      { x: 3, length: 3 },
      { x: 7, length: 1 },
    ]);
    expect(evaluation.survivable).toBe(0);
    expect(evaluation.danger).toEqual([GENERATOR.noDanger, GENERATOR.noDanger]);
  });
});

describe('selection (03 D.4–D.5): worst→best, index floor(3(N−1)/5)', () => {
  const ev = (
    signature: string,
    survivable: number,
    clearing = 0,
    danger: [number, number] = [5, 20],
  ): Evaluation => ({
    signature,
    survivable,
    clearing,
    danger,
  });

  it('picks the 60th percentile of the surviving candidates', () => {
    const pool = [ev('a', 1), ev('b', 5), ev('c', 3), ev('d', 2), ev('e', 4)];
    // worst→best: a(1) d(2) c(3) e(4) b(5); N=5 → index 2 → c
    expect(selectCandidate(pool).signature).toBe('c');
  });

  it('drops zero-survival candidates when any candidate survives', () => {
    const pool = [ev('x', 0), ev('p', 3), ev('q', 1), ev('r', 2)];
    // pool → p, q, r; worst→best q r p; N=3 → index 1 → r
    expect(selectCandidate(pool).signature).toBe('r');
  });

  it('uses clearing, then lower danger, then the lower signature to break ties', () => {
    expect(selectCandidate([ev('b', 2, 1), ev('a', 2, 0)]).signature).toBe('a'); // worst→best a, b; index 0
    expect(selectCandidate([ev('b', 2, 1, [3, 9]), ev('a', 2, 1, [4, 9])]).signature).toBe('a');
    expect(selectCandidate([ev('b', 2, 1, [3, 9]), ev('a', 2, 1, [3, 8])]).signature).toBe('b');
    expect(selectCandidate([ev('b', 2), ev('a', 2)]).signature).toBe('b');
  });

  it('when no candidate survives, chooses the highest-ranked one', () => {
    const none = [
      ev('m', 0, 0, [GENERATOR.noDanger, GENERATOR.noDanger]),
      ev('k', 0, 0, [GENERATOR.noDanger, GENERATOR.noDanger]),
    ];
    expect(selectCandidate(none).signature).toBe('k');
  });

  it('rejects an empty pool', () => {
    expect(() => selectCandidate([])).toThrow();
  });
});

describe('seeded preview source', () => {
  const request = (seed: number) => ({
    previewId: 7,
    turnNumber: 3,
    bars: r12State().bars,
    prngState: seedPrng(seed),
    level: 1,
    unlockRows: 0,
    guardianCharges: 0 as const,
  });

  it('is deterministic, grammar-valid, colours cyclically, and advances the PRNG', () => {
    fc.assert(
      fc.property(anySeed, (seed) => {
        const a = seededPreviewSource(request(seed));
        expect(canonicalJson(seededPreviewSource(request(seed)))).toBe(canonicalJson(a));
        expect(validateRowDefinition({ previewId: 7, bars: a.bars })).toMatchObject({ ok: true });
        a.bars.forEach((b, i) => expect(b.styleId).toBe((7 + i) % GENERATOR.styles));
        expect(a.prngState).not.toEqual(seedPrng(seed));
      }),
      { numRuns: 25 },
    );
  });

  it('RNG-02: the locked preview is the row inserted whichever legal move the player makes', () => {
    const engine = createEngine(seededPreviewSource);
    const before = r12State();
    const locked = before.nextRow;
    for (const [id, x] of [
      [2, 4],
      [3, 4],
      [4, 0],
    ] as const) {
      const inserted = engine
        .submitMove(before, submit(before, id, x))
        .events.find((e) => e.type === 'RowInserted');
      expect(inserted?.payload).toMatchObject({ previewId: locked?.previewId });
      expect(
        (inserted?.payload as unknown as { bars: { x: number; length: number }[] }).bars.map(
          ({ x, length }) => [x, length],
        ),
      ).toEqual(locked?.bars.map(({ x, length }) => [x, length]));
    }
  });

  it('RNG-04: a rejected no-op uses no PRNG; the next preview is the same afterwards', () => {
    const engine = createEngine(seededPreviewSource);
    const before = r12State();
    const rejected = engine.submitMove(before, submit(before, 1, 0));
    expect(rejected.state).toBe(before);
    const a = engine.submitMove(before, submit(before, 2, 4));
    const b = engine.submitMove(rejected.state, submit(rejected.state, 2, 4));
    expect(canonicalJson(b)).toBe(canonicalJson(a));
  });
});
