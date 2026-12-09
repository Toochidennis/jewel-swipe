/**
 * sfc32 gameplay PRNG (ADR-0008 conditions: exact seed initialization, uint32 arithmetic,
 * state serialization, fixed test vectors, replay reproducibility).
 * Vectors were computed by an independent Python implementation of the same definition.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nextUint32, seedPrng, uniformInt, weightedChoice } from '../src/prng';

const VECTORS: [seed: number, words: number[], outputs: number[]][] = [
  [
    0,
    [99621017, 2830175463, 1368817051, 1275600331],
    [4205396811, 3543653536, 1222415357, 3047368389, 387095348],
  ],
  [
    1,
    [2459862799, 1621824973, 3310820794, 2041432051],
    [1828152527, 3394835397, 2967886022, 2251045104, 4148684523],
  ],
  [
    12,
    [547844195, 398663841, 2511664577, 2424398618],
    [3370906654, 3953575957, 1578266960, 2009118963, 2742237394],
  ],
  [
    4294967295,
    [3832797739, 97081743, 2665032317, 1778835776],
    [1413747962, 91561161, 3282502067, 2190738929, 3748440605],
  ],
];

describe('sfc32 test vectors (independent reference)', () => {
  it.each(VECTORS)('seed %i', (seed, words, outputs) => {
    let state = seedPrng(seed);
    expect(state).toEqual({ algorithm: 'sfc32', words });
    for (const expected of outputs) {
      const [value, next] = nextUint32(state);
      expect(value).toBe(expected);
      state = next;
    }
  });
});

describe('PRNG state handling', () => {
  it('is pure: the input state is never changed, and equal states give equal draws', () => {
    const state = seedPrng(7);
    const copy = JSON.parse(JSON.stringify(state));
    expect(nextUint32(state)).toEqual(nextUint32(copy));
    expect(state).toEqual(copy);
  });

  it('serializes losslessly: a JSON round trip continues the same stream', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), fc.nat(20), (seed, skip) => {
        let state = seedPrng(seed);
        for (let i = 0; i < skip; i++) state = nextUint32(state)[1];
        const restored = JSON.parse(JSON.stringify(state));
        expect(nextUint32(restored)).toEqual(nextUint32(state));
      }),
    );
  });

  it('rejects seeds outside uint32', () => {
    for (const bad of [-1, 2 ** 32, 1.5, Number.NaN])
      expect(() => seedPrng(bad)).toThrow(RangeError);
  });
});

describe('uniformInt (unbiased: rejection sampling)', () => {
  it('stays in range and is deterministic', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 1, max: 97 }), (seed, n) => {
        const [a, sa] = uniformInt(seedPrng(seed), n);
        const [b, sb] = uniformInt(seedPrng(seed), n);
        expect(a).toBe(b);
        expect(sa).toEqual(sb);
        expect(a >= 0 && a < n).toBe(true);
      }),
    );
  });

  it('covers every value for a small range', () => {
    let state = seedPrng(3);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const [v, s] = uniformInt(state, 5);
      seen.add(v);
      state = s;
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('rejects a non-positive or non-integer range', () => {
    expect(() => uniformInt(seedPrng(1), 0)).toThrow(RangeError);
    expect(() => uniformInt(seedPrng(1), 2.5)).toThrow(RangeError);
  });

  it('redraws when a value falls in the biased tail', () => {
    // n = 3·2^30 + 1 makes the accepted range just over 3/4 of uint32, so some draws are rejected
    const n = 3 * 2 ** 30 + 1;
    let state = seedPrng(5);
    for (let i = 0; i < 50; i++) {
      const [v, s] = uniformInt(state, n);
      expect(v).toBeLessThan(n);
      state = s;
    }
  });
});

describe('weightedChoice (integer weights, 03 C)', () => {
  it('returns only options with positive weight, proportionally', () => {
    let state = seedPrng(11);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 2000; i++) {
      const [v, s] = weightedChoice<'a' | 'b' | 'c'>(state, [
        ['a', 15],
        ['b', 55],
        ['c', 30],
        ['z' as 'a', 0],
      ]);
      counts[v] += 1;
      state = s;
    }
    expect(counts.a + counts.b + counts.c).toBe(2000);
    expect(counts.b).toBeGreaterThan(counts.c);
    expect(counts.c).toBeGreaterThan(counts.a);
  });

  it('rejects an empty or all-zero weight list', () => {
    expect(() => weightedChoice(seedPrng(1), [])).toThrow(RangeError);
    expect(() => weightedChoice(seedPrng(1), [['a', 0]])).toThrow(RangeError);
  });
});
