/**
 * CR-004 WU1 (contract 3.0.0): specials are carried through the existing turn — copied from
 * the preview source, kept on insertion (Bounty starts at age 0), reported when their row
 * clears — and the preview is checked against S-3..S-5. Unlocks follow ADR-0020.
 * Expected values are derived from CR-004 §§3, 5, 7.2, 8.1, not recorded from the engine.
 */
import {
  validateGameState,
  validateTranscript,
  type GameState,
  type RowSegment,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import {
  bountyValue,
  createEngine,
  fixturePreviewSource,
  PreviewSourceError,
  unlockedKinds,
  unlockRows,
  type PreviewRequest,
} from '../src/index';
import { Transcript } from '../src/transcript';
import { deepFreeze, r12State, submit } from './helpers';

const seg = (x: number, length: 1 | 2 | 3 | 4, styleId = 0): RowSegment => ({ x, length, styleId });

/** R12 with bar 1 a Spark and bar 3 an aged Bounty; preview 1 carries a Bounty and a Beam. */
function specialR12(): GameState {
  const base = r12State();
  return {
    ...base,
    bars: base.bars.map((b) =>
      b.id === 1
        ? { ...b, special: 'spark' as const }
        : b.id === 3
          ? { ...b, special: 'bounty' as const, bountyAge: 2 }
          : b,
    ),
    nextRow: {
      previewId: 1,
      bars: [{ ...seg(0, 1, 4), special: 'bounty' }, seg(2, 3, 0), seg(6, 2, 1)],
    },
  };
}

describe('specials carried through a turn (CR-004 §8.1, WU1)', () => {
  it('reports cleared specials, inserts the preview special with Bounty age 0, copies the next', () => {
    const before = deepFreeze(specialR12());
    expect(validateGameState(before)).toMatchObject({ ok: true });
    const requests: PreviewRequest[] = [];
    const next: RowSegment[] = [{ ...seg(0, 2, 2), special: 'surge' }, seg(3, 4, 3)];
    const engine = createEngine((request) => {
      requests.push(request);
      return fixturePreviewSource([next], 2)(request);
    });

    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(result.status).toBe('accepted');
    const cleared = result.events.find((e) => e.type === 'RowsCleared');
    expect(cleared?.payload).toMatchObject({
      removedBarIds: [1, 2, 3, 4],
      specials: [
        { blockId: 1, kind: 'spark' },
        { blockId: 3, kind: 'bounty' },
      ],
    });
    const inserted = result.events.find((e) => e.type === 'RowInserted');
    expect(inserted?.payload).toEqual({
      previewId: 1,
      bars: [
        { id: 5, x: 0, y: 9, length: 1, styleId: 4, special: 'bounty', bountyAge: 0 },
        { id: 6, x: 2, y: 9, length: 3, styleId: 0 },
        { id: 7, x: 6, y: 9, length: 2, styleId: 1 },
      ],
    });
    expect(result.state.nextRow).toEqual({ previewId: 2, bars: next });
    // §7.2: one row cleared this turn → unlockRows = min(27, 0 + 1); no Guardian banked
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ level: 1, unlockRows: 1, guardianCharges: 0 });
    expect(validateGameState(result.state)).toMatchObject({ ok: true });
    // WU2: the cleared Spark and Bounty activate in the wave's Effect Phase (§8.3)
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
  });

  it('passes the run unlock base into the request, capped at 27 (ADR-0020)', () => {
    const before = deepFreeze({ ...r12State(), unlockBaseRows: 27 });
    const requests: PreviewRequest[] = [];
    const engine = createEngine((request) => {
      requests.push(request);
      return fixturePreviewSource([[seg(0, 2, 2), seg(3, 4, 3)]], 2)(request);
    });
    expect(engine.submitMove(before, submit(before, 2, 4)).status).toBe('accepted');
    expect(requests[0]?.unlockRows).toBe(27);
  });

  it('newRun gives the first preview the command unlock base, capped at 27', () => {
    const requests: PreviewRequest[] = [];
    const engine = createEngine((request) => {
      requests.push(request);
      return fixturePreviewSource([[seg(0, 2, 2), seg(3, 4, 3)]], 1)(request);
    });
    const created = engine.newRun({
      type: 'NewRun',
      runId: 'cr004-unlocks',
      seed: 7,
      rulesVersion: '2.2',
      balanceVersion: '2.2',
      unlockBaseRows: 12,
    });
    expect(created.state).toMatchObject({ unlockBaseRows: 12, guardianCharges: 0 });
    expect(requests[0]).toMatchObject({ level: 1, unlockRows: 12, guardianCharges: 0 });
  });
});

describe('the preview is checked against the special limits (CR-004 S-4, S-5)', () => {
  const run = (before: GameState, next: readonly RowSegment[]) => {
    const engine = createEngine(fixturePreviewSource([next], 2));
    return () => engine.submitMove(before, submit(before, 2, 4));
  };
  /** R12 plus a resting bar at x6-7, y8 that survives the clear and keeps `special`. */
  const withSurvivor = (special: 'guardian' | 'beam', extra: Partial<GameState> = {}) => {
    const base = r12State();
    return deepFreeze({
      ...base,
      bars: [...base.bars, { id: 5, x: 6, y: 8, length: 2 as const, styleId: 0, special }],
      nextBarId: 6,
      ...extra,
    });
  };

  it('rejects a fourth special across board and preview', () => {
    const before = deepFreeze({
      ...specialR12(),
      nextRow: {
        previewId: 1,
        bars: [
          { ...seg(0, 1, 4), special: 'bounty' as const },
          { ...seg(2, 3, 0), special: 'beam' as const },
          seg(6, 2, 1),
        ],
      },
    });
    // Bars 1 and 3 clear; the board then holds the two inserted specials, the preview a third.
    expect(run(before, [{ ...seg(0, 2, 2), special: 'nova' }, seg(3, 4, 3)])).not.toThrow();
    const full = deepFreeze({
      ...before,
      nextRow: {
        previewId: 1,
        bars: [
          { ...seg(0, 1, 4), special: 'bounty' as const },
          { ...seg(2, 3, 0), special: 'beam' as const },
          { ...seg(6, 2, 1), special: 'drill' as const },
        ],
      },
    });
    expect(validateGameState(full)).toMatchObject({ ok: false });
    expect(run(full, [{ ...seg(0, 2, 2), special: 'nova' }, seg(3, 4, 3)])).toThrow(
      new PreviewSourceError('preview would break the special limits (CR-004 S-4, S-5)'),
    );
  });

  it('rejects a second Guardian', () => {
    const before = withSurvivor('guardian');
    expect(run(before, [{ ...seg(0, 2, 2), special: 'guardian' }, seg(3, 4, 3)])).toThrow(
      PreviewSourceError,
    );
    expect(run(before, [{ ...seg(0, 2, 2), special: 'spark' }, seg(3, 4, 3)])).not.toThrow();
  });

  it('rejects a Guardian while a charge is banked', () => {
    const before = withSurvivor('beam', { guardianCharges: 1 });
    expect(run(before, [{ ...seg(0, 2, 2), special: 'guardian' }, seg(3, 4, 3)])).toThrow(
      PreviewSourceError,
    );
  });

  it('rejects a preview with two special segments (S-3) through the row grammar', () => {
    const before = deepFreeze(r12State());
    expect(
      run(before, [
        { ...seg(0, 2, 2), special: 'spark' },
        { ...seg(3, 4, 3), special: 'beam' },
      ]),
    ).toThrow(PreviewSourceError);
  });
});

describe('bountyValue (CR-004 §10: the UI label)', () => {
  it('is what a Bounty of that age pays: 8 × (2 + age)', () => {
    expect([0, 1, 8].map(bountyValue)).toEqual([16, 24, 80]);
  });
});

describe('unlocks (ADR-0020)', () => {
  it('effective unlock rows are the base plus rows cleared, capped at 27', () => {
    expect(unlockRows({ unlockBaseRows: 0, rowsClearedTotal: 0 })).toBe(0);
    expect(unlockRows({ unlockBaseRows: 10, rowsClearedTotal: 5 })).toBe(15);
    expect(unlockRows({ unlockBaseRows: 20, rowsClearedTotal: 40 })).toBe(27);
  });

  it('a kind unlocks every 3 rows in canonical order', () => {
    expect(unlockedKinds(0)).toEqual(['spark']);
    expect(unlockedKinds(2)).toEqual(['spark']);
    expect(unlockedKinds(3)).toEqual(['spark', 'beam']);
    expect(unlockedKinds(26)).toEqual([
      'spark',
      'beam',
      'surge',
      'nova',
      'comet',
      'drill',
      'bounty',
      'prism',
      'magnet',
    ]);
    expect(unlockedKinds(27)).toHaveLength(10);
    expect(unlockedKinds(27).at(-1)).toBe('guardian');
  });
});

describe('Transcript.bonus (CR-004 §3.2)', () => {
  it('emits BonusAwarded for the current wave, then the matching ScoreChanged', () => {
    const t = new Transcript(4, 40);
    t.clearWave([9], [1, 2]);
    t.bonus('spark', 1, 1, 1, 16);
    expect(t.events.slice(-2).map((e) => [e.type, e.payload])).toEqual([
      ['BonusAwarded', { source: 'spark', blockId: 1, waveIndex: 1, basis: 1, points: 16 }],
      ['ScoreChanged', { from: 48, to: 64, delta: 16 }],
    ]);
    expect(t.score).toBe(64);
  });
});
