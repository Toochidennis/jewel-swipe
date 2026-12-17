/**
 * The gameplay PRNG: sfc32 (ADR-0008), pure and serializable.
 *
 * Seeding: four words from splitmix32(seed), then 12 outputs discarded. Every operation
 * is 32-bit unsigned arithmetic, and the state is plain data `{algorithm, words}`
 * (02 R10). Functions return `[value, nextState]` and never mutate their input.
 */
import type { PrngState } from '@prismline/game-contracts';

const DISCARD = 12;
type Words = [number, number, number, number];

/** One sfc32 step: [output, next words]. */
function step([a, b, c, d]: Words): [number, Words] {
  const t = (((a + b) >>> 0) + d) >>> 0;
  const nd = (d + 1) >>> 0;
  const na = (b ^ (b >>> 9)) >>> 0;
  const nb = (c + (c << 3)) >>> 0;
  const rotated = ((c << 21) | (c >>> 11)) >>> 0;
  const nc = (rotated + t) >>> 0;
  return [t, [na, nb, nc, nd]];
}

/** The initial state for a uint32 seed. */
export function seedPrng(seed: number): PrngState {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError(`seed must be an unsigned 32-bit integer, got ${seed}`);
  }
  let s = seed;
  const splitmix = (): number => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
  let words: Words = [splitmix(), splitmix(), splitmix(), splitmix()];
  for (let i = 0; i < DISCARD; i++) words = step(words)[1];
  return { algorithm: 'sfc32', words };
}

/** The next uint32 output and the advanced state. */
export function nextUint32(state: PrngState): [number, PrngState] {
  const [value, words] = step([...state.words]);
  return [value, { algorithm: 'sfc32', words }];
}

/** An unbiased integer in [0, n): rejection sampling over uint32 (no modulo bias). */
export function uniformInt(state: PrngState, n: number): [number, PrngState] {
  if (!Number.isInteger(n) || n < 1)
    throw new RangeError(`range must be a positive integer, got ${n}`);
  const limit = 2 ** 32 - (2 ** 32 % n);
  let current = state;
  for (;;) {
    const [value, next] = nextUint32(current);
    current = next;
    if (value < limit) return [value % n, current];
  }
}

/** One option drawn with probability proportional to its integer weight. */
export function weightedChoice<T>(
  state: PrngState,
  options: readonly (readonly [T, number])[],
): [T, PrngState] {
  const total = options.reduce((sum, [, w]) => sum + w, 0);
  if (total <= 0) throw new RangeError('weightedChoice needs at least one positive weight');
  const [roll, next] = uniformInt(state, total);
  let acc = 0;
  for (const [value, weight] of options) {
    acc += weight;
    if (roll < acc) return [value, next];
  }
  /* c8 ignore next */ throw new RangeError('unreachable: roll exceeds the total weight');
}
