/**
 * CR-004 WU2: the Effect Phase (§3.3, §4) and the score-only kinds Spark, Surge and Bounty
 * (§5.1, §5.3, §5.7), plus Bounty ageing (turn step 6). Removal kinds arrive in WU4; here a
 * stand-in removal table drives union, credit, depth 2 and DEPTH_LIMIT through the same loop.
 * Expected values are derived from CR-004 §§2.2, 3–5 and CR-003, not recorded from the engine.
 */
import fc from 'fast-check';
import {
  validateGameState,
  validateTranscript,
  type Bar,
  type BarLength,
  type EffectArea,
  type GameEvent,
  type RowSegment,
  type SpecialKind,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, EngineStateError, fixturePreviewSource } from '../src/index';
import { fullRows } from '../src/physics';
import { effectPhase, type RemovalTable } from '../src/special';
import { Transcript } from '../src/transcript';
import { deepFreeze, r12State, readyBoard, stateWith, submit, type BarSpec } from './helpers';

const bar = (
  id: number,
  x: number,
  y: number,
  length: BarLength,
  special?: SpecialKind,
  bountyAge?: number,
): Bar => ({
  id,
  x,
  y,
  length,
  styleId: 0,
  ...(special === undefined ? {} : { special }),
  ...(bountyAge === undefined ? {} : { bountyAge }),
});
const seg = (x: number, length: 1 | 2 | 3 | 4, styleId = 0): RowSegment => ({ x, length, styleId });
const summary = (events: readonly GameEvent[]) => events.map((e) => [e.type, e.payload]);

/** A transcript that has just recorded wave 1 (one row; P_1 = 8) clearing `cleared`. */
function afterWave(cleared: readonly Bar[], score = 0, recording = true): Transcript {
  const t = new Transcript(1, score, recording);
  t.clearWave(
    [9],
    cleared.map((b) => b.id),
    cleared.flatMap((b) => (b.special === undefined ? [] : [{ blockId: b.id, kind: b.special }])),
  );
  t.events.length = 0; // keep only the Effect Phase in the assertions below
  return t;
}

/** A stand-in removal table: each source removes the listed ids that are still on the board. */
function fakeRemovals(targets: Record<number, number[]>): RemovalTable {
  const area: Record<string, EffectArea> = {
    beam: { shape: 'beam', columns: [0], rows: [] },
    nova: { shape: 'box', xFrom: 0, xTo: 7, yFrom: 0, yTo: 9 },
  };
  const fn = (source: Bar, board: readonly Bar[]) => ({
    area: area[source.special as string] as EffectArea,
    targets: board.filter((b) => (targets[source.id] ?? []).includes(b.id)).map((b) => b.id),
  });
  return { beam: fn, nova: fn };
}

describe('Effect Phase without specials', () => {
  it('emits nothing and returns the board unchanged', () => {
    const board = [bar(5, 0, 9, 2)];
    const t = afterWave([bar(1, 0, 8, 4)]);
    expect(effectPhase(board, [bar(1, 0, 8, 4)], t)).toEqual(board);
    expect(t.events).toEqual([]);
    expect(t.score).toBe(8);
  });
});

describe('Spark (§5.1): 16 × min(k, 3), basis k', () => {
  it('pays 16 / 32 / 48 / 48 in waves 1–4 with a chained score', () => {
    const t = new Transcript(1);
    const paid: unknown[] = [];
    for (let k = 1; k <= 4; k++) {
      const spark = bar(k, 0, 9, 4, 'spark');
      t.clearWave([9], [k], [{ blockId: k, kind: 'spark' }]);
      const before = t.events.length;
      effectPhase([], [spark], t);
      paid.push(...summary(t.events.slice(before)));
    }
    // waves: 8, 24, 40, 56 (CR-003 growth of 8·R·W with one row per wave)
    expect(paid).toEqual([
      ['SpecialActivated', { blockId: 1, kind: 'spark', depth: 1, waveIndex: 1, byBlockId: null }],
      ['BonusAwarded', { source: 'spark', blockId: 1, waveIndex: 1, basis: 1, points: 16 }],
      ['ScoreChanged', { from: 8, to: 24, delta: 16 }],
      ['SpecialActivated', { blockId: 2, kind: 'spark', depth: 1, waveIndex: 2, byBlockId: null }],
      ['BonusAwarded', { source: 'spark', blockId: 2, waveIndex: 2, basis: 2, points: 32 }],
      ['ScoreChanged', { from: 48, to: 80, delta: 32 }],
      ['SpecialActivated', { blockId: 3, kind: 'spark', depth: 1, waveIndex: 3, byBlockId: null }],
      ['BonusAwarded', { source: 'spark', blockId: 3, waveIndex: 3, basis: 3, points: 48 }],
      ['ScoreChanged', { from: 120, to: 168, delta: 48 }],
      ['SpecialActivated', { blockId: 4, kind: 'spark', depth: 1, waveIndex: 4, byBlockId: null }],
      ['BonusAwarded', { source: 'spark', blockId: 4, waveIndex: 4, basis: 4, points: 48 }],
      ['ScoreChanged', { from: 224, to: 272, delta: 48 }],
    ]);
    expect(t.score).toBe(272);
  });

  it('keeps score bookkeeping when recording is off (simulations, §3.1)', () => {
    const spark = bar(1, 0, 9, 4, 'spark');
    const t = afterWave([spark], 0, false);
    effectPhase([], [spark], t);
    expect(t.events).toEqual([]);
    expect(t.score).toBe(8 + 16);
  });
});

describe('Surge (§5.3): +P_k, at most 2 per wave', () => {
  it('pays P_k twice, the third activates then fizzles CAP_REACHED; resonance counts 2', () => {
    const cleared = [bar(1, 0, 9, 2, 'surge'), bar(2, 2, 9, 2, 'surge'), bar(3, 4, 9, 4, 'surge')];
    const t = afterWave(cleared);
    effectPhase([], cleared, t);
    expect(summary(t.events)).toEqual([
      ['SpecialActivated', { blockId: 1, kind: 'surge', depth: 1, waveIndex: 1, byBlockId: null }],
      ['BonusAwarded', { source: 'surge', blockId: 1, waveIndex: 1, basis: 8, points: 8 }],
      ['ScoreChanged', { from: 8, to: 16, delta: 8 }],
      ['SpecialActivated', { blockId: 2, kind: 'surge', depth: 1, waveIndex: 1, byBlockId: null }],
      ['BonusAwarded', { source: 'surge', blockId: 2, waveIndex: 1, basis: 8, points: 8 }],
      ['ScoreChanged', { from: 16, to: 24, delta: 8 }],
      ['SpecialActivated', { blockId: 3, kind: 'surge', depth: 1, waveIndex: 1, byBlockId: null }],
      [
        'SpecialFizzled',
        { blockId: 3, kind: 'surge', reason: 'CAP_REACHED', depth: 1, waveIndex: 1 },
      ],
      ['BonusAwarded', { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 }],
      ['ScoreChanged', { from: 24, to: 40, delta: 16 }],
    ]);
  });

  it("amplifies the wave's own P_k (wave 2 of one row each: P_2 = 24), never bonuses", () => {
    const t = new Transcript(1);
    t.clearWave([9], [1]);
    const surge = bar(2, 0, 9, 4, 'surge');
    t.clearWave([9], [2], [{ blockId: 2, kind: 'surge' }]);
    effectPhase([], [surge], t);
    expect(t.events.find((e) => e.type === 'BonusAwarded')?.payload).toEqual({
      source: 'surge',
      blockId: 2,
      waveIndex: 2,
      basis: 24,
      points: 24,
    });
  });
});

describe('Bounty (§5.7): 8 × (2 + age), basis age', () => {
  it.each([
    [0, 16],
    [1, 24],
    [8, 80],
  ])('age %i pays %i', (age, points) => {
    const bounty = bar(1, 0, 9, 4, 'bounty', age);
    const t = afterWave([bounty]);
    effectPhase([], [bounty], t);
    expect(t.events.find((e) => e.type === 'BonusAwarded')?.payload).toEqual({
      source: 'bounty',
      blockId: 1,
      waveIndex: 1,
      basis: age,
      points,
    });
  });
});

describe('Bounty without a stored age', () => {
  it('pays as age 0 (16)', () => {
    const bounty = bar(1, 0, 9, 4, 'bounty');
    const t = afterWave([bounty]);
    effectPhase([], [bounty], t);
    expect(t.events.find((e) => e.type === 'BonusAwarded')?.payload).toMatchObject({
      basis: 0,
      points: 16,
    });
  });
});

describe('resonance (§4.2): 16 × min(n − 1, 4) for n ≥ 2 effective activations', () => {
  it('Spark + Bounty in one wave → n = 2 → 16, after the depth groups', () => {
    const cleared = [bar(1, 0, 9, 4, 'spark'), bar(2, 4, 9, 4, 'bounty', 2)];
    const t = afterWave(cleared);
    effectPhase([], cleared, t);
    expect(t.events.map((e) => e.type)).toEqual([
      'SpecialActivated',
      'BonusAwarded',
      'ScoreChanged',
      'SpecialActivated',
      'BonusAwarded',
      'ScoreChanged',
      'BonusAwarded',
      'ScoreChanged',
    ]);
    expect(t.events.at(-2)?.payload).toEqual({
      source: 'resonance',
      blockId: null,
      waveIndex: 1,
      basis: 2,
      points: 16,
    });
    expect(t.score).toBe(8 + 16 + 32 + 16);
  });

  it('a single activation earns none', () => {
    const spark = bar(1, 0, 9, 4, 'spark');
    const t = afterWave([spark]);
    effectPhase([], [spark], t);
    expect(t.events.filter((e) => e.type === 'BonusAwarded')).toHaveLength(1);
  });
});

describe('depths, union, credit and DEPTH_LIMIT (§3.3, §4.1, §4.6)', () => {
  it('unions removals with lowest-id credit, chains depth 2, and stops at the depth limit', () => {
    // Wave sources 2 (beam) and 3 (nova); both hit 11. Depth 2: Spark 10 (credited to 2) and
    // Nova 12 (credited to 3) activate; Nova 12 removes the Bounty 13, which hits the limit.
    const cleared = [bar(2, 0, 9, 4, 'beam'), bar(3, 4, 9, 4, 'nova')];
    const board = [
      bar(10, 0, 8, 1, 'spark'),
      bar(11, 1, 8, 1),
      bar(12, 2, 8, 1, 'nova'),
      bar(13, 3, 8, 1, 'bounty', 2),
      bar(14, 4, 8, 1),
      bar(15, 5, 8, 1),
    ];
    const t = afterWave(cleared);
    const removals = fakeRemovals({ 2: [10, 11], 3: [11, 12], 12: [13, 14] });
    const depths: number[][] = [];
    const left = effectPhase(board, cleared, t, {
      removals,
      onDepth: (b) => depths.push(b.map((x) => x.id)),
    });
    expect(left).toEqual([bar(15, 5, 8, 1)]);
    expect(depths).toEqual([[13, 14, 15], [15]]);
    expect(summary(t.events)).toEqual([
      ['SpecialActivated', { blockId: 2, kind: 'beam', depth: 1, waveIndex: 1, byBlockId: null }],
      [
        'SpecialTargeted',
        {
          blockId: 2,
          kind: 'beam',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'beam', columns: [0], rows: [] },
          targetBarIds: [10, 11],
        },
      ],
      ['SpecialActivated', { blockId: 3, kind: 'nova', depth: 1, waveIndex: 1, byBlockId: null }],
      [
        'SpecialTargeted',
        {
          blockId: 3,
          kind: 'nova',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'box', xFrom: 0, xTo: 7, yFrom: 0, yTo: 9 },
          targetBarIds: [11, 12],
        },
      ],
      [
        'BarsRemovedByEffect',
        {
          depth: 1,
          waveIndex: 1,
          removals: [
            { blockId: 10, byBlockId: 2, special: 'spark' },
            { blockId: 11, byBlockId: 2 },
            { blockId: 12, byBlockId: 3, special: 'nova' },
          ],
        },
      ],
      ['SpecialActivated', { blockId: 10, kind: 'spark', depth: 2, waveIndex: 1, byBlockId: 2 }],
      ['BonusAwarded', { source: 'spark', blockId: 10, waveIndex: 1, basis: 1, points: 16 }],
      ['ScoreChanged', { from: 8, to: 24, delta: 16 }],
      ['SpecialActivated', { blockId: 12, kind: 'nova', depth: 2, waveIndex: 1, byBlockId: 3 }],
      [
        'SpecialTargeted',
        {
          blockId: 12,
          kind: 'nova',
          depth: 2,
          waveIndex: 1,
          area: { shape: 'box', xFrom: 0, xTo: 7, yFrom: 0, yTo: 9 },
          targetBarIds: [13, 14],
        },
      ],
      [
        'BarsRemovedByEffect',
        {
          depth: 2,
          waveIndex: 1,
          removals: [
            { blockId: 13, byBlockId: 12, special: 'bounty' },
            { blockId: 14, byBlockId: 12 },
          ],
        },
      ],
      [
        'SpecialFizzled',
        { blockId: 13, kind: 'bounty', reason: 'DEPTH_LIMIT', depth: 2, waveIndex: 1 },
      ],
      // n = 4 effective activations (2, 3, 10, 12) → 16 × 3
      ['BonusAwarded', { source: 'resonance', blockId: null, waveIndex: 1, basis: 4, points: 48 }],
      ['ScoreChanged', { from: 24, to: 72, delta: 48 }],
    ]);
  });

  it('a removal with no targets fizzles NO_TARGET, removes nothing and is not resonant', () => {
    const cleared = [bar(2, 0, 9, 4, 'beam'), bar(3, 4, 9, 4, 'spark')];
    const t = afterWave(cleared);
    const board = [bar(10, 0, 8, 2)];
    expect(effectPhase(board, cleared, t, { removals: fakeRemovals({}) })).toEqual(board);
    expect(summary(t.events)).toEqual([
      ['SpecialActivated', { blockId: 3, kind: 'spark', depth: 1, waveIndex: 1, byBlockId: null }],
      ['BonusAwarded', { source: 'spark', blockId: 3, waveIndex: 1, basis: 1, points: 16 }],
      ['ScoreChanged', { from: 8, to: 24, delta: 16 }],
      ['SpecialActivated', { blockId: 2, kind: 'beam', depth: 1, waveIndex: 1, byBlockId: null }],
      [
        'SpecialTargeted',
        {
          blockId: 2,
          kind: 'beam',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'beam', columns: [0], rows: [] },
          targetBarIds: [],
        },
      ],
      ['SpecialFizzled', { blockId: 2, kind: 'beam', reason: 'NO_TARGET', depth: 1, waveIndex: 1 }],
    ]);
  });

  it('§3.6: no depth ever leaves a full row (random stable boards and removals)', () => {
    fc.assert(
      fc.property(readyBoard, fc.array(fc.nat(), { maxLength: 12 }), (state, picks) => {
        const ids = state.bars.map((b) => b.id);
        const hit = picks.flatMap((p) => (ids.length === 0 ? [] : [ids[p % ids.length] as number]));
        // the wave's specials sit on bars no longer on the board (ids above the board's)
        const sources = [bar(900, 0, 9, 4, 'beam'), bar(901, 4, 9, 4, 'nova')];
        const t = afterWave(sources);
        const half = Math.ceil(hit.length / 2);
        effectPhase(state.bars, sources, t, {
          removals: fakeRemovals({ 900: hit.slice(0, half), 901: hit.slice(half) }),
          onDepth: (b) => expect(fullRows(b)).toEqual([]),
        });
      }),
    );
  });
});

describe('kinds that are not built yet fail loudly (WU5–WU6)', () => {
  it.each(['magnet', 'guardian'] as const)('%s', (kind) => {
    const special = bar(1, 0, 9, 4, kind);
    expect(() => effectPhase([], [special], afterWave([special]))).toThrow(EngineStateError);
  });
});

describe('a removal table without the kind', () => {
  it('fails loudly instead of skipping the special', () => {
    const beam = bar(1, 0, 9, 4, 'beam');
    expect(() => effectPhase([], [beam], afterWave([beam]), { removals: {} })).toThrow(
      EngineStateError,
    );
  });
});

describe('Transcript.bonus guards F-03 (§3.1)', () => {
  it.each([0, 12, -8])('rejects %i points', (points) => {
    expect(() => new Transcript(1).bonus('spark', 1, 1, 1, points)).toThrow(EngineStateError);
  });
});

describe('specials resolve inside a committed turn', () => {
  it('a cleared Spark and Bounty pay, resonate, and the transcript is grammar-valid', () => {
    const base = r12State();
    const before = deepFreeze({
      ...base,
      bars: base.bars.map((b) =>
        b.id === 1
          ? { ...b, special: 'spark' as const }
          : b.id === 3
            ? { ...b, special: 'bounty' as const, bountyAge: 2 }
            : b,
      ),
    });
    const engine = createEngine(fixturePreviewSource([[seg(0, 2, 2), seg(3, 4, 3)]], 2));
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
    // wave 8 + Spark 16 + Bounty 8·(2+2) = 32 + resonance 16
    expect(result.state.score).toBe(72);
    expect(validateGameState(result.state)).toMatchObject({ ok: true });
  });
});

describe('Bounty ageing (§5.7, turn step 6)', () => {
  const ages = (events: readonly GameEvent[]) =>
    events.flatMap((e) => (e.type === 'BountiesAged' ? [e.payload] : []));

  /** R12 plus a Bounty E (id 5) at x6-7, y8 that survives the turn. */
  const withBounty = (age: number, preview: readonly RowSegment[]) => {
    const base = r12State();
    return deepFreeze({
      ...base,
      bars: [...base.bars, bar(5, 6, 8, 2, 'bounty', age)],
      nextBarId: 6,
      nextRow: { previewId: 1, bars: preview },
    });
  };
  const engine = createEngine(fixturePreviewSource([[seg(0, 2, 2), seg(3, 4, 3)]], 2));

  it('ages a surviving Bounty before LevelChanged; one inserted this turn stays at 0', () => {
    const before = withBounty(3, [{ ...seg(0, 1, 4), special: 'bounty' }, seg(2, 3), seg(6, 2, 1)]);
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(ages(result.events)).toEqual([{ bars: [{ blockId: 5, fromAge: 3, toAge: 4 }] }]);
    const types = result.events.map((e) => e.type);
    expect(types.indexOf('BountiesAged')).toBeGreaterThan(types.lastIndexOf('BarsFell'));
    expect(result.state.bars.find((b) => b.id === 5)?.bountyAge).toBe(4);
    expect(result.state.bars.find((b) => b.id === 6)).toMatchObject({
      special: 'bounty',
      bountyAge: 0,
    });
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
    expect(validateGameState(result.state)).toMatchObject({ ok: true });
  });

  it('stops at age 8 and emits nothing when no bar aged', () => {
    const before = withBounty(8, [seg(0, 1, 4), seg(2, 3), seg(6, 2, 1)]);
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(ages(result.events)).toEqual([]);
    expect(result.state.bars.find((b) => b.id === 5)?.bountyAge).toBe(8);
  });

  it('also ages on a losing turn', () => {
    const column: BarSpec[] = [9, 8, 7, 6, 5, 4, 3, 2, 1].map((y) => [0, y, 1]);
    const plain = stateWith([...column, [4, 9, 1]], {
      nextRow: { previewId: 1, bars: [seg(0, 2), seg(3, 3), seg(7, 1)] },
    });
    const before = deepFreeze({
      ...plain,
      bars: plain.bars.map((b) =>
        b.id === 2 ? { ...b, special: 'bounty' as const, bountyAge: 0 } : b,
      ),
    });
    const result = createEngine(fixturePreviewSource([], 2)).submitMove(
      before,
      submit(before, 10, 5),
    );
    expect(result.state.phase).toBe('GAME_OVER');
    expect(ages(result.events)).toEqual([{ bars: [{ blockId: 2, fromAge: 0, toAge: 1 }] }]);
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
  });
});
