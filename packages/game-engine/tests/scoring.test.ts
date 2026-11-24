/** Scoring and progression (02 R07, 03 A/B; spec 11 SC-01..SC-05). */
import { validateGameState, validateTranscript } from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, fixturePreviewSource } from '../src/index';
import { wavePoints } from '../src/transcript';
import { r12State, submit } from './helpers';

describe('wave points (03 A formula)', () => {
  it.each([
    ['SC-01: 1 row, wave 1', 1, 1, 100],
    ['SC-02: 2 rows, wave 1', 2, 1, 250],
    ['1 row, wave 2', 1, 2, 200],
    ['SC-04: 3 rows, wave 2', 3, 2, 700],
    ['multiplier caps at 5 (wave 7, 1 row)', 1, 7, 500],
    ['4 rows, wave 5', 4, 5, 2150],
  ])('%s', (_, rows, wave, points) => {
    expect(wavePoints(rows, wave)).toBe(points);
  });

  it('SC-03 / 03 A examples: 1+1 rows over two waves = 300; 2 then 1 = 450', () => {
    expect(wavePoints(1, 1) + wavePoints(1, 2)).toBe(300);
    expect(wavePoints(2, 1) + wavePoints(1, 2)).toBe(450);
  });
});

describe('progression (03 B: level = 1 + floor(rows / 10), display only)', () => {
  it('SC-05: the 10th cleared row raises the level to 2, reported after the last wave', () => {
    const before = { ...r12State(), score: 900, rowsClearedTotal: 9, level: 1 };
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
    expect(result.state).toMatchObject({ score: 1000, rowsClearedTotal: 10, level: 2 });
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
