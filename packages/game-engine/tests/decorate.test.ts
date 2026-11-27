/**
 * CR-004 WU3: generator decoration (§7.3) — the early playable slice with Spark, Surge and
 * Bounty. Draw sequence: 0 draws for preview ids 1–3; otherwise draw A, plus B (kind) and
 * C (bar) when the row is decorated. Eligibility is keyed by unlock rows, never by level.
 */
import fc from 'fast-check';
import {
  validateGameState,
  validateTranscript,
  type Bar,
  type GameState,
  type LegalMove,
  type MoveResult,
  type PrngState,
  type RowSegment,
  type SpecialKind,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, seededPreviewSource } from '../src/index';
import { decorate, IMPLEMENTED_KINDS, rowPermille, SPECIALS } from '../src/generator';
import { seedPrng, uniformInt, weightedChoice } from '../src/prng';
import { submit } from './helpers';

const ROW: readonly RowSegment[] = [
  { x: 0, length: 2, styleId: 4 },
  { x: 3, length: 4, styleId: 0 },
  { x: 7, length: 1, styleId: 1 },
];
const request = (over: Partial<Parameters<typeof decorate>[1]> = {}) => ({
  previewId: 4,
  turnNumber: 30, // the Guardian's turn gate is open (§7.3)
  bars: [] as readonly Bar[],
  level: 1,
  unlockRows: 27,
  guardianCharges: 0 as const,
  ...over,
});

/** The §7.3 draw sequence replayed independently with the PRNG primitives. */
function replay(
  prng: PrngState,
  level: number,
  eligible: readonly SpecialKind[],
): { kind: SpecialKind | null; index: number; prng: PrngState; draws: number } {
  const [r, a] = uniformInt(prng, 1000);
  if (r >= rowPermille(level)) return { kind: null, index: -1, prng: a, draws: 1 };
  const [kind, b] = weightedChoice(
    a,
    eligible.map((k) => [k, SPECIALS.weights[k]] as const),
  );
  const [index, c] = uniformInt(b, ROW.length);
  return { kind, index, prng: c, draws: 3 };
}

describe('balance table (§2.2)', () => {
  it('starts at preview 4', () => expect(SPECIALS.fromPreviewId).toBe(4));

  it('row rate by per-run level: min(160, 110 + floor(50(L−1)/7))', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 30].map(rowPermille)).toEqual([
      110, 117, 124, 131, 138, 145, 152, 160, 160, 160,
    ]);
  });
});

describe('decorate (§7.3)', () => {
  it('previews 1–3 draw nothing and stay plain', () => {
    const prng = seedPrng(5);
    for (const previewId of [1, 2, 3]) {
      expect(decorate(ROW, request({ previewId }), prng)).toEqual([ROW, prng]);
    }
  });

  it('follows the draw sequence exactly (draw A; B and C only when decorated)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 0, max: 27 }),
        (seed, level, unlockRows) => {
          const prng = seedPrng(seed);
          const eligible = IMPLEMENTED_KINDS.filter((k) => SPECIALS.unlockRows[k] <= unlockRows);
          const want = replay(prng, level, eligible);
          const [row, next] = decorate(ROW, request({ level, unlockRows }), prng);
          expect(next).toEqual(want.prng);
          if (want.kind === null) expect(row).toEqual(ROW);
          else {
            expect(row.map((s) => s.special ?? null)).toEqual(
              ROW.map((_, i) => (i === want.index ? want.kind : null)),
            );
            expect(row.map(({ x, length, styleId }) => ({ x, length, styleId }))).toEqual(ROW);
          }
        },
      ),
    );
  });

  it('eligibility follows unlock rows, not level: level 8 with 0 unlock rows gives only Spark', () => {
    const kinds = new Set<SpecialKind>();
    for (let seed = 0; seed < 400; seed++) {
      const [row] = decorate(ROW, request({ level: 8, unlockRows: 0 }), seedPrng(seed));
      for (const s of row) if (s.special !== undefined) kinds.add(s.special);
    }
    expect([...kinds]).toEqual(['spark']);
  });

  it('threshold edges: each implemented kind unlocks exactly at its row count (ADR-0020)', () => {
    const seen = (unlockRows: number) => {
      const kinds = new Set<SpecialKind>();
      for (let seed = 0; seed < 2500; seed++) {
        const [row] = decorate(ROW, request({ unlockRows }), seedPrng(seed));
        for (const s of row) if (s.special !== undefined) kinds.add(s.special);
      }
      return [...kinds].sort();
    };
    for (const kind of IMPLEMENTED_KINDS) {
      const at = SPECIALS.unlockRows[kind];
      if (at > 0) expect(seen(at - 1)).not.toContain(kind);
      expect(seen(at)).toContain(kind);
    }
    expect(seen(27)).toEqual([...IMPLEMENTED_KINDS].sort());
  });

  it('draws A but never decorates when the board already holds 3 specials (S-4)', () => {
    const board: Bar[] = (['spark', 'surge', 'bounty'] as const).map((special, i) => ({
      id: i + 1,
      x: i * 2,
      y: 9,
      length: 2,
      styleId: 0,
      special,
      ...(special === 'bounty' ? { bountyAge: 0 } : {}),
    }));
    for (let seed = 0; seed < 300; seed++) {
      const prng = seedPrng(seed);
      const [row, next] = decorate(ROW, request({ bars: board, level: 8 }), prng);
      expect(row).toEqual(ROW);
      expect(next).toEqual(uniformInt(prng, 1000)[1]);
    }
  });
});

describe('seeded runs carry specials (early playable slice)', () => {
  it('specials appear from preview 4 on; every state and transcript stays valid; deterministic', () => {
    const play = () => {
      const engine = createEngine(seededPreviewSource);
      const created = engine.newRun({
        type: 'NewRun',
        runId: 'wu3-slice',
        seed: 20261127,
        rulesVersion: '2.2',
        balanceVersion: '2.2',
        unlockBaseRows: 27,
      });
      if (created.state === null) throw new Error('NewRun rejected');
      let state: GameState = created.state;
      const kinds: SpecialKind[] = [];
      for (let turn = 0; turn < 120 && state.phase === 'READY'; turn++) {
        const row = state.nextRow;
        expect(row === null || row.previewId >= 4 || row.bars.every((s) => !s.special)).toBe(true);
        for (const s of row?.bars ?? []) if (s.special !== undefined) kinds.push(s.special);
        const move: LegalMove | undefined = engine.enumerateLegalMoves(state)[0];
        const result: MoveResult =
          move === undefined
            ? engine.advanceRow(state, {
                type: 'AdvanceRow',
                runId: state.runId,
                expectedTurn: state.turnNumber,
              })
            : engine.submitMove(state, submit(state, move.blockId, move.targetX));
        expect(result.status).toBe('accepted');
        expect(validateTranscript(result.events)).toMatchObject({ ok: true });
        expect(validateGameState(result.state)).toMatchObject({ ok: true });
        state = result.state;
      }
      return { kinds, final: state };
    };
    const a = play();
    expect(a.kinds.length).toBeGreaterThan(0);
    expect(play()).toEqual(a);
  });
});
