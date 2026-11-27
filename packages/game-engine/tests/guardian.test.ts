/**
 * CR-004 WU6: Guardian (§5.10) and the Guardian spend (§6, amends 02 R08), plus its
 * decoration gates (§7.3). With this unit all ten kinds are implemented.
 */
import {
  SPECIAL_KINDS,
  validateGameState,
  validateTranscript,
  type Bar,
  type BarLength,
  type RowSegment,
  type SpecialKind,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, EngineStateError, fixturePreviewSource } from '../src/index';
import { decorate, IMPLEMENTED_KINDS } from '../src/generator';
import { seedPrng } from '../src/prng';
import { effectPhase } from '../src/special';
import { Transcript } from '../src/transcript';
import { deepFreeze, r12State, stateWith, submit, type BarSpec } from './helpers';

const bar = (id: number, x: number, y: number, length: BarLength, special?: SpecialKind): Bar => ({
  id,
  x,
  y,
  length,
  styleId: 0,
  ...(special === undefined ? {} : { special }),
});
const seg = (x: number, length: 1 | 2 | 3 | 4): RowSegment => ({ x, length, styleId: 0 });

function wave(cleared: Bar[], charges: 0 | 1 = 0): Transcript {
  const t = new Transcript(1, 0, true, charges);
  t.clearWave(
    [9],
    cleared.map((b) => b.id),
    cleared.map((b) => ({ blockId: b.id, kind: b.special as SpecialKind })),
  );
  return t;
}

describe('Guardian activation (§5.10)', () => {
  it('charges, emits GuardianCharged, and never counts for resonance', () => {
    const cleared = [bar(1, 0, 9, 4, 'guardian'), bar(2, 4, 9, 4, 'spark')];
    const t = wave(cleared);
    const before = t.events.length;
    effectPhase([], cleared, t);
    expect(t.guardianCharged).toBe(true);
    expect(t.events.slice(before).map((e) => [e.type, e.payload])).toEqual([
      [
        'SpecialActivated',
        { blockId: 1, kind: 'guardian', depth: 1, waveIndex: 1, byBlockId: null },
      ],
      ['GuardianCharged', { blockId: 1, depth: 1, waveIndex: 1 }],
      ['SpecialActivated', { blockId: 2, kind: 'spark', depth: 1, waveIndex: 1, byBlockId: null }],
      ['BonusAwarded', { source: 'spark', blockId: 2, waveIndex: 1, basis: 1, points: 16 }],
      ['ScoreChanged', { from: 8, to: 24, delta: 16 }],
    ]);
  });

  it('activating with a banked or already-earned charge is an engine error (S-5)', () => {
    const g = bar(1, 0, 9, 4, 'guardian');
    expect(() => effectPhase([], [g], wave([g], 1))).toThrow(EngineStateError);
    const two = [g, bar(2, 4, 9, 4, 'guardian')];
    expect(() => effectPhase([], two, wave(two))).toThrow(EngineStateError);
  });
});

describe('Guardian at depth 2 and with recording off (§11.1, Codex WU4–WU6 review)', () => {
  it('a Guardian removed by a Beam activates at depth 2 and charges', () => {
    const beam = bar(1, 0, 9, 1, 'beam');
    const guardian = bar(5, 0, 7, 2, 'guardian');
    const t = wave([beam]);
    effectPhase([guardian], [beam], t);
    expect(t.guardianCharged).toBe(true);
    expect(t.events.find((e) => e.type === 'GuardianCharged')?.payload).toEqual({
      blockId: 5,
      depth: 2,
      waveIndex: 1,
    });
  });

  it('charges with recording off, as in generator simulations', () => {
    const g = bar(1, 0, 9, 4, 'guardian');
    const t = new Transcript(1, 0, false);
    t.clearWave([9], [1], [{ blockId: 1, kind: 'guardian' }]);
    effectPhase([], [g], t);
    expect(t.events).toEqual([]);
    expect(t.guardianCharged).toBe(true);
  });
});

describe('a committed turn that clears a Guardian banks the charge', () => {
  it('guardianCharges becomes 1 and the turn stays valid', () => {
    const base = r12State();
    const before = deepFreeze({
      ...base,
      bars: base.bars.map((b) => (b.id === 1 ? { ...b, special: 'guardian' as const } : b)),
    });
    const requests: number[] = [];
    const engine = createEngine((req) => {
      requests.push(req.guardianCharges);
      return fixturePreviewSource([[seg(0, 2), seg(3, 4)]], 2)(req);
    });
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(result.state.guardianCharges).toBe(1);
    expect(requests).toEqual([1]); // §7.2: the charge after this turn's step 8
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
    expect(validateGameState(result.state)).toMatchObject({ ok: true });
  });
});

describe('Guardian spend (§6)', () => {
  // The column at x0 (ids 1–9, y9..1) rises to y0 after the shift; bar 9 tops it.
  const column: BarSpec[] = [9, 8, 7, 6, 5, 4, 3, 2, 1].map((y) => [0, y, 1]);
  const losing = (charges: 0 | 1) => {
    const plain = stateWith([...column, [4, 9, 1]], {
      nextRow: { previewId: 1, bars: [seg(0, 2), seg(3, 3), seg(7, 1)] },
      guardianCharges: charges,
    });
    return deepFreeze({
      ...plain,
      bars: plain.bars.map((b) => (b.id === 9 ? { ...b, special: 'spark' as const } : b)),
    });
  };
  const engine = createEngine(fixturePreviewSource([[seg(0, 2), seg(3, 4)]], 2));

  it('removes the top row instead of losing, fizzles its specials, and uses the charge', () => {
    const before = losing(1);
    expect(validateGameState(before)).toMatchObject({ ok: true });
    const result = engine.submitMove(before, submit(before, 10, 5));
    const spend = result.events.findIndex((e) => e.type === 'GuardianSpent');
    const tail = result.events.slice(spend, spend + 3).map((e) => [e.type, e.payload]);
    expect(tail).toEqual([
      ['GuardianSpent', { removedBarIds: [9] }],
      [
        'SpecialFizzled',
        { blockId: 9, kind: 'spark', reason: 'GUARDIAN', depth: null, waveIndex: null },
      ],
      [
        'PreviewLocked',
        { previewId: 2, rowDefinition: { previewId: 2, bars: [seg(0, 2), seg(3, 4)] } },
      ],
    ]);
    expect(result.events.some((e) => e.type === 'GameEnded')).toBe(false);
    expect(result.state).toMatchObject({ phase: 'READY', guardianCharges: 0, score: 0 });
    expect(result.state.bars.some((b) => b.y === 0)).toBe(false);
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
    expect(validateGameState(result.state)).toMatchObject({ ok: true });
  });

  it('a plain top-row bar is removed without a fizzle', () => {
    const before = deepFreeze({
      ...losing(1),
      bars: stateWith([...column, [4, 9, 1]]).bars,
    });
    const result = engine.submitMove(before, submit(before, 10, 5));
    expect(result.events.filter((e) => e.type === 'SpecialFizzled')).toEqual([]);
    expect(result.events.find((e) => e.type === 'GuardianSpent')?.payload).toEqual({
      removedBarIds: [9],
    });
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
  });

  it('without a charge the loss is unchanged (02 R08)', () => {
    const before = losing(0);
    const result = createEngine(fixturePreviewSource([], 2)).submitMove(
      before,
      submit(before, 10, 5),
    );
    expect(result.state.phase).toBe('GAME_OVER');
    expect(result.events.some((e) => e.type === 'GuardianSpent')).toBe(false);
  });

  it('a safe turn keeps the charge', () => {
    const before = deepFreeze({ ...r12State(), guardianCharges: 1 as const });
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(result.state.guardianCharges).toBe(1);
  });
});

describe('decoration gates for the Guardian (§7.3)', () => {
  const row: RowSegment[] = [seg(0, 2), seg(3, 4), seg(7, 1)];
  const guardians = (over: { turnNumber?: number; guardianCharges?: 0 | 1; bars?: Bar[] }) => {
    let n = 0;
    for (let seed = 0; seed < 4000; seed++) {
      const [out] = decorate(
        row,
        {
          previewId: 9,
          turnNumber: 30,
          bars: [],
          level: 8,
          unlockRows: 27,
          guardianCharges: 0,
          ...over,
        },
        seedPrng(seed),
      );
      if (out.some((s) => s.special === 'guardian')) n++;
    }
    return n;
  };

  it('appears from turn 30 with 27 unlock rows, and never when gated', () => {
    expect(guardians({})).toBeGreaterThan(0);
    expect(guardians({ turnNumber: 29 })).toBe(0);
    expect(guardians({ guardianCharges: 1 })).toBe(0);
    expect(guardians({ bars: [bar(1, 0, 9, 2, 'guardian')] })).toBe(0);
  });

  it('all ten kinds are implemented (§12 WU6)', () => {
    expect([...IMPLEMENTED_KINDS]).toEqual([...SPECIAL_KINDS]);
  });
});
