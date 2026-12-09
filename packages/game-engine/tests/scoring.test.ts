/** Scoring and progression (CR-003: 8 × rows × waves per turn; 03 B level; spec 11 SC-*). */
import { validateGameState, validateTranscript } from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, fixturePreviewSource } from '../src/index';
import { turnPoints, waveDelta } from '../src/transcript';
import { r12State, submit } from './helpers';

describe('turn points (CR-003: 8 × rows cleared × waves)', () => {
  it.each([
    ['1 row, 1 wave', 1, 1, 8],
    ['2 rows, 1 wave', 2, 1, 16],
    ['1 + 1 rows over 2 waves (reference +32)', 2, 2, 32],
    ['3 rows over 3 waves', 3, 3, 72],
    ['no clears', 0, 0, 0],
  ])('%s', (_, rows, waves, points) => {
    expect(turnPoints(rows, waves)).toBe(points);
  });

  it('per-wave deltas sum to the turn total', () => {
    // 1 row, then 1 row in wave 2: 8, then 24 → 32
    expect(waveDelta(0, 1, 1)).toBe(8);
    expect(waveDelta(1, 1, 2)).toBe(24);
    // 2 rows, then 1 row in wave 2: 16, then 32 → 48 = 8 × 3 × 2
    expect(waveDelta(0, 2, 1)).toBe(16);
    expect(waveDelta(2, 1, 2)).toBe(32);
    expect(waveDelta(0, 2, 1) + waveDelta(2, 1, 2)).toBe(turnPoints(3, 2));
  });
});

describe('progression (03 B: level = 1 + floor(rows / 10), display only)', () => {
  it('SC-05: the 10th cleared row raises the level to 2, reported after the last wave', () => {
    const before = { ...r12State(), score: 72, rowsClearedTotal: 9, level: 1 };
    expect(validateGameState(before)).toMatchObject({ ok: true });
    const engine = createEngine(
      fixturePreviewSource(
        [
          [
            { x: 0, length: 2, styleId: 2 },
            { x: 3, length: 4, styleId: 3 },
          ],
        ],
        2,
      ),
    );
    const result = engine.submitMove(before, submit(before, 2, 4));
    expect(validateTranscript(result.events)).toMatchObject({ ok: true });
    const types = result.events.map((e) => e.type);
    expect(types.slice(-2)).toEqual(['LevelChanged', 'PreviewLocked']);
    expect(result.events.find((e) => e.type === 'LevelChanged')?.payload).toEqual({
      fromLevel: 1,
      toLevel: 2,
    });
    expect(result.state).toMatchObject({ score: 80, rowsClearedTotal: 10, level: 2 });
  });

  it('a turn without clears scores nothing and emits no score or level events', () => {
    const before = r12State();
    const engine = createEngine(
      fixturePreviewSource(
        [
          [
            { x: 0, length: 2, styleId: 2 },
            { x: 3, length: 4, styleId: 3 },
          ],
        ],
        2,
      ),
    );
    const result = engine.submitMove(before, submit(before, 1, 0)); // A is already at x0
    // a legal slide that clears nothing: C (id 3) 6→4
    const moved = engine.submitMove(before, submit(before, 3, 4));
    expect(result.status).toBe('no_op');
    expect(
      moved.events.some((e) => ['RowsCleared', 'ScoreChanged', 'LevelChanged'].includes(e.type)),
    ).toBe(false);
    expect(moved.state).toMatchObject({ score: 0, rowsClearedTotal: 0, level: 1 });
  });
});
