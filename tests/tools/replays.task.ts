/**
 * Golden replay writer (`npm run fixtures:replays`; Gate 3). Not part of `npm test`.
 *
 * 1. Fixture-preview replays (the Gate 2 scenarios): re-run each one's initial state and
 *    commands through the engine and rewrite statuses, events, checksums and final state
 *    in the contract 1.0.0 format. Before writing, it proves the physics did not change:
 *    with the scoring fields removed (ScoreChanged events, pointsAwarded, score, rows, level)
 *    the new events and final state must equal the old ones exactly.
 * 2. Seeded replays: NewRun + a fixed policy (the first legal move in canonical order, or
 *    Advance Row on a deadlock) through the production generator, plus rejected commands.
 *
 * `npm run test:replay` then checks every replay byte for byte, including after a save and
 * restore before each step.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import {
  canonicalJson,
  CONTRACTS_VERSION,
  stateChecksum,
  validateFixture,
  validateGameState,
  validateTranscript,
  type Bar,
  type BarLength,
  type ContractFixture,
  type EventPayloads,
  type GameCommand,
  type GameEvent,
  type GameEventType,
  type GameState,
  type ReplayData,
  type ReplayStep,
  type RowSegment,
  type SpecialKind,
} from '@prismline/game-contracts';
import {
  createEngine,
  fixturePreviewSource,
  unlockedKinds,
  type Engine,
} from '@prismline/game-engine';

type Json = ReturnType<typeof JSON.parse>;
const require = createRequire(import.meta.url);
const dir = dirname(require.resolve('@prismline/game-contracts/fixtures/state.r12-ready.json'));

/** Applies one command; returns the step record and the next state. */
export function apply(
  engine: Engine,
  state: GameState | null,
  command: GameCommand,
): { step: ReplayStep; state: GameState } {
  if (command.type === 'NewRun') {
    const result = engine.newRun(command);
    if (result.status !== 'accepted') throw new Error('a replay NewRun must be accepted');
    return {
      step: {
        command,
        status: result.status,
        events: result.events,
        stateChecksum: stateChecksum(result.state),
      },
      state: result.state,
    };
  }
  if (state === null) throw new Error('a turn command needs a state');
  const result =
    command.type === 'SubmitMove'
      ? engine.submitMove(state, command)
      : command.type === 'Revive'
        ? engine.revive(state, command)
        : engine.advanceRow(state, command);
  return {
    step: {
      command,
      status: result.status,
      events: result.events,
      stateChecksum: stateChecksum(result.state),
    },
    state: result.state,
  };
}

/** Scoring removed: what a Gate 2 factual transcript / state contained. */
const unscored = (events: readonly GameEvent[]): Json =>
  events
    .filter((e) => e.type !== 'ScoreChanged')
    .map((e, sequence) => {
      const copy = JSON.parse(JSON.stringify(e));
      delete copy.payload.pointsAwarded;
      return { ...copy, sequence };
    });
const unscoredState = (s: GameState): Json => ({ ...s, score: 0, rowsClearedTotal: 0, level: 1 });

function write(fixture: ContractFixture): void {
  const checked = validateFixture(fixture);
  if (!checked.ok) throw new Error(`${fixture.fixtureId}: ${checked.issues.join('; ')}`);
  writeFileSync(join(dir, `${fixture.fixtureId}.json`), `${JSON.stringify(fixture, null, 2)}\n`);
}

it('rewrites the fixture-preview replays (physics unchanged)', () => {
  // The CR-004 goldens are built from scratch below, not regenerated from an older file.
  const files = readdirSync(dir).filter(
    (f) =>
      f.startsWith('replay.') &&
      f.endsWith('.json') &&
      !f.startsWith('replay.cr004-') &&
      !f.startsWith('replay.cr005-'),
  );
  for (const file of files) {
    const old = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Json;
    if (old.data.previewSource === 'seeded') continue;
    const initial = old.data.initialState as GameState;
    const engine = createEngine(fixturePreviewSource(old.data.previews, initial.nextPreviewId));
    let state = initial;
    const steps: ReplayStep[] = [];
    old.data.steps.forEach((oldStep: Json) => {
      const next = apply(engine, state, oldStep.command);
      expect(next.step.status).toBe(oldStep.status);
      expect(canonicalJson(unscored(next.step.events))).toBe(
        canonicalJson(unscored(oldStep.events)),
      );
      steps.push(next.step);
      state = next.state;
    });
    expect(canonicalJson(unscoredState(state))).toBe(
      canonicalJson(unscoredState(old.data.finalState)),
    );
    const data: ReplayData = {
      previewSource: 'fixture',
      initialState: initial,
      previews: old.data.previews,
      steps,
      finalState: state,
    };
    write({
      ...old,
      contractsVersion: CONTRACTS_VERSION,
      specRefs: [...new Set([...old.specRefs, '02 R07'])],
      notes:
        'Gate 2 golden replay, regenerated at Gate 3 (contract 1.0.0) and for CR-003 scoring (contract 2.0.0; ' +
        '8 x rows x waves). Each regeneration proved the physics unchanged: without the ' +
        'scoring fields, events and final state equal the Gate 2 originals. Physics outcomes ' +
        'follow 02 R04-R09 and match the hand-derived assertions in ' +
        'packages/game-engine/tests/turn.test.ts; bar ids, styles, seed, PRNG words and preview ' +
        'rows are sample inputs.',
      data,
    });
  }
});

/** NewRun, then the first legal move (or Advance Row) until GAME_OVER or `maxTurns`. */
function seededRun(
  seed: number,
  runId: string,
  maxTurns: number,
  extra: (s: GameState) => GameCommand[],
  unlockBaseRows = 0,
) {
  const engine = createEngine();
  const opening = apply(engine, null, {
    type: 'NewRun',
    runId,
    seed,
    rulesVersion: '2.2',
    balanceVersion: '2.2',
    unlockBaseRows,
  });
  const steps = [opening.step];
  let state = opening.state;
  for (const command of extra(state)) {
    const r = apply(engine, state, command);
    steps.push(r.step);
    state = r.state;
  }
  while (state.phase === 'READY' && state.turnNumber < maxTurns) {
    const [move] = engine.enumerateLegalMoves(state);
    const command: GameCommand =
      move === undefined
        ? { type: 'AdvanceRow', runId, expectedTurn: state.turnNumber }
        : { type: 'SubmitMove', runId, expectedTurn: state.turnNumber, ...move };
    const r = apply(engine, state, command);
    steps.push(r.step);
    state = r.state;
  }
  return { steps, state };
}

it('writes the seeded replays', () => {
  const runs: [string, number, string, string, number, (s: GameState) => GameCommand[]][] = [
    [
      'replay.seeded-s1-start',
      1,
      'golden-s1',
      'Seed 1 from NewRun: rejected stale, no-op and not-deadlocked commands use no PRNG (RNG-04), then 20 turns of the first legal move.',
      20,
      (s) => [
        { type: 'SubmitMove', runId: s.runId, expectedTurn: 3, blockId: 2, targetX: 4 },
        { type: 'SubmitMove', runId: s.runId, expectedTurn: 0, blockId: 1, targetX: 0 },
        { type: 'AdvanceRow', runId: s.runId, expectedTurn: 0 },
      ],
    ],
    [
      'replay.seeded-s3-game-over',
      3,
      'golden-s3',
      'Seed 3 from NewRun to GAME_OVER with the first legal move every turn; a later command is rejected with GAME_OVER.',
      1000,
      () => [],
    ],
  ];
  for (const [fixtureId, seed, runId, description, maxTurns, extra] of runs) {
    const { steps, state } = seededRun(seed, runId, maxTurns, extra);
    let finalSteps = steps;
    if (state.phase === 'GAME_OVER') {
      const after = apply(createEngine(), state, {
        type: 'AdvanceRow',
        runId,
        expectedTurn: state.turnNumber,
      });
      finalSteps = [...steps, after.step];
    }
    write({
      fixtureId,
      contractsVersion: CONTRACTS_VERSION,
      kind: 'replay',
      normative: false,
      specRefs: ['02 R10', '11 RNG-01', '11 RNG-03', '11 RNG-04', '03 C', '03 D'],
      description,
      notes:
        'Gate 3 seeded golden replay: regression baseline for the production generator ' +
        '(ADR-0014), the fixed starting board (ADR-0015), scoring and checksums. Values are ' +
        'engine output, not spec-derived; any change to them is a behavior change.',
      data: {
        previewSource: 'seeded',
        initialState: null,
        previews: [],
        steps: finalSteps,
        finalState: state,
      },
    });
  }
});

// ---------------------------------------------------------------- CR-004 goldens (WU7)

const CR004_NOTES =
  'CR-004 WU7 golden replay (contract 3.0.0). The asserted outcomes (activations, targets, ' +
  'removals and credits, bonuses with exact points, pulls, Guardian charge and spend, fizzles, ' +
  'final score) are hand-derived from CR-004 sections 3-6 and checked by ' +
  'tests/tools/replays.task.ts before the file is written; the remaining event details are ' +
  'engine output. Bar ids, styles, seed, PRNG words and preview rows are sample inputs.';

const bar = (
  id: number,
  x: number,
  y: number,
  length: BarLength,
  styleId: number,
  special?: SpecialKind,
  bountyAge = 0,
): Bar => ({
  id,
  x,
  y,
  length,
  styleId,
  ...(special === undefined ? {} : { special }),
  ...(special === 'bounty' ? { bountyAge } : {}),
});
const seg = (x: number, length: BarLength, styleId: number, special?: SpecialKind): RowSegment => ({
  x,
  length,
  styleId,
  ...(special === undefined ? {} : { special }),
});

/** Plain incoming rows: cells 0-5 (gaps 6, 7) and cells 0, 2-4, 6-7 (gaps 1, 5). */
const ROW_A: readonly RowSegment[] = [seg(0, 2, 0), seg(2, 2, 1), seg(4, 2, 2)];
const ROW_B: readonly RowSegment[] = [seg(0, 1, 3), seg(2, 3, 4), seg(6, 2, 0)];

/** A length-1 tower in column 0 from row `from` up to row `to` (ids from `firstId`). */
const tower = (firstId: number, from: number, to: number): Bar[] =>
  Array.from({ length: from - to + 1 }, (_, i) => bar(firstId + i, 0, from - i, 1, i % 5));

interface Cr004Run {
  readonly steps: readonly ReplayStep[];
  readonly final: GameState;
}

interface Cr004Scenario {
  readonly name: string;
  readonly description: string;
  readonly specRefs: readonly string[];
  readonly bars: readonly Bar[];
  readonly nextRow?: readonly RowSegment[];
  /** Fixture previews from preview id 2 (the initial locked preview is id 1). */
  readonly previews: readonly (readonly RowSegment[])[];
  /** One accepted slide per turn: [blockId, targetX]. */
  readonly moves: readonly (readonly [number, number])[];
  readonly check: (run: Cr004Run) => void;
}

const of = <K extends GameEventType>(step: ReplayStep | undefined, type: K): EventPayloads[K][] =>
  (step?.events ?? []).filter((e) => e.type === type).map((e) => e.payload as EventPayloads[K]);

const activated = (
  blockId: number,
  kind: SpecialKind,
  depth: 1 | 2 = 1,
  byBlockId: number | null = null,
  waveIndex = 1,
) => ({ blockId, kind, depth, waveIndex, byBlockId });

/** Asserts a scenario with exactly one wave whose Effect Phase is as given. */
const oneWave = (
  run: Cr004Run,
  rowIndices: number[],
  removedBarIds: number[],
  pointsAwarded: number,
  specials: { blockId: number; kind: SpecialKind }[],
) =>
  expect(of(run.steps[0], 'RowsCleared')).toEqual([
    { waveIndex: 1, rowIndices, removedBarIds, pointsAwarded, specials },
  ]);

const CR004_SCENARIOS: readonly Cr004Scenario[] = [
  // ------------------------------------------------------------------ per type
  {
    name: 'spark',
    description:
      'Spark on a row-9 bar: bar 3 drops 6->7 and completes row 9 (wave 1); the Spark pays 16 x min(1, 3) = 16.',
    specRefs: ['CR-004 §5.1', 'CR-004 §3.3', 'CR-004 §3.2'],
    bars: [bar(1, 0, 9, 4, 0, 'spark'), bar(2, 4, 9, 3, 1), bar(3, 6, 8, 1, 2)],
    previews: [ROW_B],
    moves: [[3, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 3], 8, [{ blockId: 1, kind: 'spark' }]);
      expect(of(run.steps[0], 'SpecialActivated')).toEqual([activated(1, 'spark')]);
      expect(of(run.steps[0], 'BonusAwarded')).toEqual([
        { source: 'spark', blockId: 1, waveIndex: 1, basis: 1, points: 16 },
      ]);
      expect(run.final.score).toBe(24);
    },
  },
  {
    name: 'beam',
    description:
      'Beam (length 3, column 1) cleared with row 9: its band is column 1, rows 0-8 (BEAM_RANGE 9); it removes bars 3 (row 8) and 6 (row 7); bar 5 off the column falls.',
    specRefs: ['CR-004 §5.2', 'CR-004 §3.3', 'CR-004 §3.4'],
    bars: [
      bar(1, 0, 9, 3, 0, 'beam'),
      bar(2, 3, 9, 4, 1),
      bar(3, 0, 8, 2, 2),
      bar(4, 6, 8, 1, 3),
      bar(5, 3, 8, 2, 4),
      bar(6, 1, 7, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[4, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 4], 8, [{ blockId: 1, kind: 'beam' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 1,
          kind: 'beam',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'beam', columns: [1], rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], fallback: null },
          targetBarIds: [3, 6],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')).toEqual([
        {
          depth: 1,
          waveIndex: 1,
          removals: [
            { blockId: 3, byBlockId: 1 },
            { blockId: 6, byBlockId: 1 },
          ],
        },
      ]);
      expect(of(run.steps[0], 'BonusAwarded')).toEqual([]);
      expect(run.final.bars.find((b) => b.id === 5)).toMatchObject({ x: 3, y: 8 });
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'surge',
    description:
      'Surge in a two-row wave: bar 5 drops into row 9 and bar 6 then falls into row 8; rows 8 and 9 clear as wave 1 (P_1 = 16) and the Surge pays +16.',
    specRefs: ['CR-004 §5.3', 'CR-004 §3.2', '02 R07'],
    bars: [
      bar(1, 0, 9, 4, 0, 'surge'),
      bar(2, 4, 9, 3, 1),
      bar(3, 0, 8, 4, 2),
      bar(4, 4, 8, 2, 3),
      bar(5, 6, 8, 1, 4),
      bar(6, 6, 7, 2, 0),
    ],
    previews: [ROW_B],
    moves: [[5, 7]],
    check: (run) => {
      oneWave(run, [8, 9], [1, 2, 3, 4, 5, 6], 16, [{ blockId: 1, kind: 'surge' }]);
      expect(of(run.steps[0], 'SpecialActivated')).toEqual([activated(1, 'surge')]);
      expect(of(run.steps[0], 'BonusAwarded')).toEqual([
        { source: 'surge', blockId: 1, waveIndex: 1, basis: 16, points: 16 },
      ]);
      expect(run.final.score).toBe(32);
      expect(run.final.rowsClearedTotal).toBe(2);
    },
  },
  {
    name: 'nova',
    description:
      'Nova (x 2-3, row 9) cleared with row 9: its box x 1-4, rows 8-9 removes bars 5 and 6 in row 8; bar 4 outside the box stays and bar 8 above it falls.',
    specRefs: ['CR-004 §5.4', 'CR-004 §3.3', 'CR-004 §3.4'],
    bars: [
      bar(1, 0, 9, 2, 0),
      bar(2, 2, 9, 2, 1, 'nova'),
      bar(3, 4, 9, 3, 2),
      bar(4, 0, 8, 1, 3),
      bar(5, 1, 8, 1, 4),
      bar(6, 3, 8, 2, 0),
      bar(7, 6, 8, 1, 1),
      bar(8, 3, 7, 1, 2),
    ],
    previews: [ROW_B],
    moves: [[7, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 3, 7], 8, [{ blockId: 2, kind: 'nova' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 2,
          kind: 'nova',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'box', xFrom: 1, xTo: 4, yFrom: 8, yTo: 9 },
          targetBarIds: [5, 6],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 5, byBlockId: 2 },
        { blockId: 6, byBlockId: 2 },
      ]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'comet',
    description:
      'Comet on row 9 strips the topmost occupied row of the post-wave board (row 6, bar 7), far above its own row.',
    specRefs: ['CR-004 §5.5', 'CR-004 §3.3'],
    bars: [
      bar(1, 0, 9, 4, 0, 'comet'),
      bar(2, 4, 9, 3, 1),
      bar(3, 0, 8, 2, 2),
      bar(4, 6, 8, 1, 3),
      bar(5, 0, 7, 1, 4),
      bar(6, 1, 7, 1, 0),
      bar(7, 1, 6, 2, 1),
    ],
    previews: [ROW_B],
    moves: [[4, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 4], 8, [{ blockId: 1, kind: 'comet' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 1,
          kind: 'comet',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'row', row: 6 },
          targetBarIds: [7],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 7, byBlockId: 1 },
      ]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'drill',
    description:
      'Drill (x 0-1, row 8): bar 6 drops into row 8 and completes it; the Drill hits the nearest bar below in columns 0 and 1 (bar 1 in row 9, hit once).',
    specRefs: ['CR-004 §5.6', 'CR-004 §3.3'],
    bars: [
      bar(1, 0, 9, 4, 0),
      bar(2, 4, 9, 3, 1),
      bar(3, 0, 8, 2, 2, 'drill'),
      bar(4, 3, 8, 3, 3),
      bar(5, 6, 8, 2, 4),
      bar(6, 1, 7, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[6, 2]],
    check: (run) => {
      oneWave(run, [8], [3, 4, 5, 6], 8, [{ blockId: 3, kind: 'drill' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 3,
          kind: 'drill',
          depth: 1,
          waveIndex: 1,
          area: {
            shape: 'drill',
            columns: [0, 1],
            hits: [
              { column: 0, blockId: 1, row: 9 },
              { column: 1, blockId: 1, row: 9 },
            ],
            fallback: null,
          },
          targetBarIds: [1],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 1, byBlockId: 3 },
      ]);
      expect(run.final.bars.filter((b) => b.id < 7)).toEqual([bar(2, 4, 8, 3, 1)]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'drill-bore-up',
    description:
      'Drill on row 9 (x 0-1) with nothing below: bar 4 slides 4->6, drops and completes row 9; each column bores up to its nearest bar above (bar 3, row 8, hit once); bar 5 falls.',
    specRefs: ['CR-004 §5.6 (owner amendment 2026-11-29)', 'CR-004 §3.3'],
    bars: [
      bar(1, 0, 9, 2, 0, 'drill'),
      bar(2, 2, 9, 4, 1),
      bar(3, 0, 8, 2, 2),
      bar(4, 4, 8, 2, 3),
      bar(5, 0, 7, 1, 4),
    ],
    previews: [ROW_B],
    moves: [[4, 6]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 4], 8, [{ blockId: 1, kind: 'drill' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 1,
          kind: 'drill',
          depth: 1,
          waveIndex: 1,
          area: {
            shape: 'drill',
            columns: [0, 1],
            hits: [
              { column: 0, blockId: 3, row: 8 },
              { column: 1, blockId: 3, row: 8 },
            ],
            fallback: null,
          },
          targetBarIds: [3],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 3, byBlockId: 1 },
      ]);
      expect(of(run.steps[0], 'SpecialFizzled')).toEqual([]);
      expect(run.final.bars.filter((b) => b.id < 6)).toEqual([bar(5, 0, 8, 1, 4)]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'beam-fallback',
    description:
      'Beam on row 9 (column 0) with nothing above it: bar 4 slides 6->7, drops and completes row 9; the band is empty, so the Beam removes the one nearest bar (bar 5, distance 4, not bar 6 at 6); bar 6 falls.',
    specRefs: ['CR-004 §5.2 and §5.11 (ADR-0023)', 'CR-004 §3.3'],
    bars: [
      bar(1, 0, 9, 1, 0, 'beam'),
      bar(2, 1, 9, 4, 1),
      bar(3, 5, 9, 2, 2),
      bar(4, 6, 8, 1, 3),
      bar(5, 3, 8, 2, 4),
      bar(6, 4, 7, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[4, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 3, 4], 8, [{ blockId: 1, kind: 'beam' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 1,
          kind: 'beam',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'beam', columns: [0], rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], fallback: 5 },
          targetBarIds: [5],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 5, byBlockId: 1 },
      ]);
      expect(of(run.steps[0], 'SpecialFizzled')).toEqual([]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'drill-fallback',
    description:
      'Drill on row 9 (x 0-1) with nothing below or above its columns: bar 4 slides 6->7, drops and completes row 9; no column hits, so the Drill removes the one nearest bar (bar 6, distance 3, not bar 5 at 4).',
    specRefs: ['CR-004 §5.6 and §5.11 (ADR-0023)', 'CR-004 §3.3'],
    bars: [
      bar(1, 0, 9, 2, 0, 'drill'),
      bar(2, 2, 9, 4, 1),
      bar(3, 6, 9, 1, 2),
      bar(4, 6, 8, 1, 3),
      bar(5, 4, 8, 2, 4),
      bar(6, 3, 8, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[4, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 3, 4], 8, [{ blockId: 1, kind: 'drill' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 1,
          kind: 'drill',
          depth: 1,
          waveIndex: 1,
          area: {
            shape: 'drill',
            columns: [0, 1],
            hits: [
              { column: 0, blockId: null, row: null },
              { column: 1, blockId: null, row: null },
            ],
            fallback: 6,
          },
          targetBarIds: [6],
        },
      ]);
      expect(of(run.steps[0], 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 6, byBlockId: 1 },
      ]);
      expect(of(run.steps[0], 'SpecialFizzled')).toEqual([]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'bounty',
    description:
      'Bounty aged 2 cleared with row 9 pays 8 x (2 + 2) = 32; the surviving Bounty 3 ages 0 -> 1 and the Bounty inserted this turn (bar 6) does not age.',
    specRefs: ['CR-004 §5.7', 'CR-004 §3.1'],
    bars: [
      bar(1, 0, 9, 4, 0, 'bounty', 2),
      bar(2, 4, 9, 3, 1),
      bar(3, 0, 8, 2, 2, 'bounty', 0),
      bar(4, 6, 8, 1, 3),
    ],
    nextRow: [seg(0, 2, 0), seg(2, 2, 1, 'bounty'), seg(4, 2, 2)],
    previews: [ROW_B],
    moves: [[4, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 4], 8, [{ blockId: 1, kind: 'bounty' }]);
      expect(of(run.steps[0], 'BonusAwarded')).toEqual([
        { source: 'bounty', blockId: 1, waveIndex: 1, basis: 2, points: 32 },
      ]);
      expect(of(run.steps[0], 'BountiesAged')).toEqual([
        { bars: [{ blockId: 3, fromAge: 0, toAge: 1 }] },
      ]);
      expect(run.final.bars.find((b) => b.id === 3)?.bountyAge).toBe(1);
      expect(run.final.bars.find((b) => b.id === 6)).toMatchObject({
        special: 'bounty',
        bountyAge: 0,
      });
      expect(run.final.score).toBe(40);
    },
  },
  {
    name: 'prism',
    description:
      'Prism (cap 4): style 3 is the commonest (5 bars); the first 4 by row then id (8, 9 in row 7; 3, 4 in row 8) are removed and bar 6 is spared.',
    specRefs: ['CR-004 §5.8', 'CR-004 §4.3'],
    bars: [
      bar(1, 0, 9, 4, 0, 'prism'),
      bar(2, 4, 9, 3, 1),
      bar(3, 0, 8, 1, 3),
      bar(4, 1, 8, 1, 3),
      bar(5, 2, 8, 1, 2),
      bar(6, 3, 8, 1, 3),
      bar(7, 6, 8, 1, 4),
      bar(8, 0, 7, 1, 3),
      bar(9, 1, 7, 1, 3),
    ],
    previews: [ROW_B],
    moves: [[7, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 7], 8, [{ blockId: 1, kind: 'prism' }]);
      expect(of(run.steps[0], 'SpecialTargeted')).toEqual([
        {
          blockId: 1,
          kind: 'prism',
          depth: 1,
          waveIndex: 1,
          area: { shape: 'style', styleId: 3, cap: 4 },
          targetBarIds: [3, 4, 8, 9],
        },
      ]);
      expect(run.final.bars.filter((b) => b.id < 10).map((b) => b.id)).toEqual([5, 6]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'magnet',
    description:
      'Magnet (x 2-4, anchor 3) cleared with row 9 pulls row 8: bar 4 slides 0 -> 3 (onto the anchor), then bar 5 slides 5 -> 4 against it.',
    specRefs: ['CR-004 §5.9', 'CR-004 §3.3'],
    bars: [
      bar(1, 0, 9, 2, 0),
      bar(2, 2, 9, 3, 1, 'magnet'),
      bar(3, 5, 9, 2, 2),
      bar(4, 0, 8, 1, 3),
      bar(5, 5, 8, 1, 4),
      bar(6, 6, 8, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[6, 7]],
    check: (run) => {
      oneWave(run, [9], [1, 2, 3, 6], 8, [{ blockId: 2, kind: 'magnet' }]);
      expect(of(run.steps[0], 'BarsPulled')).toEqual([
        {
          blockId: 2,
          depth: 1,
          waveIndex: 1,
          row: 8,
          anchorX: 3,
          moves: [
            { blockId: 4, fromX: 0, toX: 3 },
            { blockId: 5, fromX: 5, toX: 4 },
          ],
        },
      ]);
      expect(run.final.score).toBe(8);
    },
  },
  {
    name: 'guardian',
    description:
      'Guardian cleared with row 9 charges (turn 1); a safe turn keeps the charge (turn 2); in turn 3 the tower reaches row 0 and the charge is spent, removing bar 11 instead of losing.',
    specRefs: ['CR-004 §5.10', 'CR-004 §6', '02 R08'],
    bars: [
      bar(1, 0, 9, 1, 0),
      bar(2, 1, 9, 3, 1, 'guardian'),
      bar(3, 4, 9, 3, 2),
      bar(4, 6, 8, 1, 3),
      ...tower(5, 8, 2),
    ],
    previews: [ROW_B, ROW_B, ROW_A],
    moves: [
      [4, 7],
      [14, 6],
      [13, 4],
    ],
    check: (run) => {
      const [t1, t2, t3] = run.steps;
      expect(of(t1, 'SpecialActivated')).toEqual([activated(2, 'guardian')]);
      expect(of(t1, 'GuardianCharged')).toEqual([{ blockId: 2, depth: 1, waveIndex: 1 }]);
      expect(of(t1, 'BonusAwarded')).toEqual([]);
      expect(of(t2, 'GuardianSpent')).toEqual([]);
      expect(of(t2, 'RowsCleared')).toEqual([]);
      expect(of(t3, 'GuardianSpent')).toEqual([{ removedBarIds: [11] }]);
      expect(of(t3, 'GameEnded')).toEqual([]);
      expect(run.final).toMatchObject({ phase: 'READY', guardianCharges: 0, score: 8 });
    },
  },
  // ------------------------------------------------------------------ combos
  {
    name: 'beam-spark',
    description:
      'Beam -> Spark: the Beam removes the Spark bar 3 at depth 1; the Spark activates at depth 2 (by 1) and pays 16; resonance n = 2 pays 16.',
    specRefs: ['CR-004 §4.1', 'CR-004 §4.2', 'CR-004 §5.1', 'CR-004 §5.2'],
    bars: [
      bar(1, 0, 9, 3, 0, 'beam'),
      bar(2, 3, 9, 4, 1),
      bar(3, 0, 8, 2, 2, 'spark'),
      bar(4, 6, 8, 1, 3),
      bar(5, 3, 8, 2, 4),
      bar(6, 1, 7, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[4, 7]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'BarsRemovedByEffect')).toEqual([
        {
          depth: 1,
          waveIndex: 1,
          removals: [
            { blockId: 3, byBlockId: 1, special: 'spark' },
            { blockId: 6, byBlockId: 1 },
          ],
        },
      ]);
      expect(of(t1, 'SpecialActivated')).toEqual([
        activated(1, 'beam'),
        activated(3, 'spark', 2, 1),
      ]);
      expect(of(t1, 'BonusAwarded')).toEqual([
        { source: 'spark', blockId: 3, waveIndex: 1, basis: 1, points: 16 },
        { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 },
      ]);
      expect(run.final.score).toBe(40);
    },
  },
  {
    name: 'nova-bounty',
    description:
      'Nova -> Bounty: the Nova box removes Bounty bar 5 (age 4); it activates at depth 2 and pays 8 x (2 + 4) = 48; resonance n = 2 pays 16.',
    specRefs: ['CR-004 §4.1', 'CR-004 §4.2', 'CR-004 §5.4', 'CR-004 §5.7'],
    bars: [
      bar(1, 0, 9, 2, 0),
      bar(2, 2, 9, 2, 1, 'nova'),
      bar(3, 4, 9, 3, 2),
      bar(4, 0, 8, 1, 3),
      bar(5, 1, 8, 1, 4, 'bounty', 4),
      bar(6, 3, 8, 2, 0),
      bar(7, 6, 8, 1, 1),
      bar(8, 3, 7, 1, 2),
    ],
    previews: [ROW_B],
    moves: [[7, 7]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'BarsRemovedByEffect')[0]?.removals).toEqual([
        { blockId: 5, byBlockId: 2, special: 'bounty' },
        { blockId: 6, byBlockId: 2 },
      ]);
      expect(of(t1, 'SpecialActivated')).toEqual([
        activated(2, 'nova'),
        activated(5, 'bounty', 2, 2),
      ]);
      expect(of(t1, 'BonusAwarded')).toEqual([
        { source: 'bounty', blockId: 5, waveIndex: 1, basis: 4, points: 48 },
        { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 },
      ]);
      expect(of(t1, 'BountiesAged')).toEqual([]);
      expect(run.final.score).toBe(72);
    },
  },
  {
    name: 'beam-prism-cap6',
    description:
      'Beam + Prism at depth 1: the Beam raises the Prism cap to 6; both target bars 4 and 10 (credited to the lower source, Beam 1); the union removes 6 bars once; resonance n = 2.',
    specRefs: ['CR-004 §4.1', 'CR-004 §4.2', 'CR-004 §4.3', 'CR-004 §5.2', 'CR-004 §5.8'],
    bars: [
      bar(1, 0, 9, 3, 0, 'beam'),
      bar(2, 3, 9, 4, 1, 'prism'),
      bar(3, 0, 8, 1, 3),
      bar(4, 1, 8, 1, 3),
      bar(5, 2, 8, 1, 3),
      bar(6, 3, 8, 1, 3),
      bar(7, 4, 8, 1, 3),
      bar(8, 6, 8, 1, 4),
      bar(9, 0, 7, 1, 2),
      bar(10, 1, 7, 1, 3),
      bar(11, 2, 7, 1, 3),
    ],
    previews: [ROW_B],
    moves: [[8, 7]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'SpecialTargeted').map((e) => [e.blockId, e.area, e.targetBarIds])).toEqual([
        [
          1,
          { shape: 'beam', columns: [1], rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], fallback: null },
          [4, 10],
        ],
        [2, { shape: 'style', styleId: 3, cap: 6 }, [3, 4, 5, 6, 10, 11]],
      ]);
      expect(of(t1, 'BarsRemovedByEffect')).toEqual([
        {
          depth: 1,
          waveIndex: 1,
          removals: [
            { blockId: 3, byBlockId: 2 },
            { blockId: 4, byBlockId: 1 },
            { blockId: 5, byBlockId: 2 },
            { blockId: 6, byBlockId: 2 },
            { blockId: 10, byBlockId: 1 },
            { blockId: 11, byBlockId: 2 },
          ],
        },
      ]);
      expect(of(t1, 'BonusAwarded')).toEqual([
        { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 },
      ]);
      expect(run.final.bars.filter((b) => b.id < 12).map((b) => [b.id, b.x, b.y])).toEqual([
        [7, 4, 8],
        [9, 0, 8],
      ]);
      expect(run.final.score).toBe(24);
    },
  },
  {
    name: 'nova-comet-depth-limit',
    description:
      'Nova -> Comet -> Spark: the Nova removes Comet bar 5; at depth 2 the Comet strips the top row (row 6), removing Spark bar 8, which fizzles DEPTH_LIMIT; resonance n = 2.',
    specRefs: ['CR-004 §4.1', 'CR-004 §4.2', 'CR-004 §4.6', 'CR-004 §5.4', 'CR-004 §5.5'],
    bars: [
      bar(1, 0, 9, 2, 0),
      bar(2, 2, 9, 2, 1, 'nova'),
      bar(3, 4, 9, 3, 2),
      bar(4, 0, 8, 1, 3),
      bar(5, 3, 8, 1, 4, 'comet'),
      bar(6, 6, 8, 1, 0),
      bar(7, 0, 7, 1, 1),
      bar(8, 0, 6, 2, 2, 'spark'),
    ],
    previews: [ROW_B],
    moves: [[6, 7]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'SpecialActivated')).toEqual([
        activated(2, 'nova'),
        activated(5, 'comet', 2, 2),
      ]);
      expect(
        of(t1, 'SpecialTargeted').map((e) => [e.blockId, e.depth, e.area, e.targetBarIds]),
      ).toEqual([
        [2, 1, { shape: 'box', xFrom: 1, xTo: 4, yFrom: 8, yTo: 9 }, [5]],
        [5, 2, { shape: 'row', row: 6 }, [8]],
      ]);
      expect(of(t1, 'BarsRemovedByEffect')).toEqual([
        { depth: 1, waveIndex: 1, removals: [{ blockId: 5, byBlockId: 2, special: 'comet' }] },
        { depth: 2, waveIndex: 1, removals: [{ blockId: 8, byBlockId: 5, special: 'spark' }] },
      ]);
      expect(of(t1, 'SpecialFizzled')).toEqual([
        { blockId: 8, kind: 'spark', reason: 'DEPTH_LIMIT', depth: 2, waveIndex: 1 },
      ]);
      expect(of(t1, 'BonusAwarded')).toEqual([
        { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 },
      ]);
      expect(run.final.score).toBe(24);
    },
  },
  {
    name: 'surge-cascade-resonance',
    description:
      'Two Surges in wave 1 (row 8, P_1 = 8) pay +8 each plus resonance 16; bar 7 then falls into row 9 and the third Surge clears in cascade wave 2 (P_2 = 24) and pays +24 (the cap is per wave).',
    specRefs: ['CR-004 §5.3', 'CR-004 §4.2', 'CR-004 §4.4', 'CR-004 §3.4', 'CR-003'],
    bars: [
      bar(1, 0, 9, 3, 0),
      bar(2, 4, 9, 4, 1, 'surge'),
      bar(3, 0, 8, 2, 2, 'surge'),
      bar(4, 2, 8, 3, 3),
      bar(5, 5, 8, 2, 4, 'surge'),
      bar(6, 6, 7, 1, 0),
      bar(7, 3, 7, 1, 1),
    ],
    previews: [ROW_B],
    moves: [[6, 7]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'RowsCleared')).toEqual([
        {
          waveIndex: 1,
          rowIndices: [8],
          removedBarIds: [3, 4, 5, 6],
          pointsAwarded: 8,
          specials: [
            { blockId: 3, kind: 'surge' },
            { blockId: 5, kind: 'surge' },
          ],
        },
        {
          waveIndex: 2,
          rowIndices: [9],
          removedBarIds: [1, 2, 7],
          pointsAwarded: 24,
          specials: [{ blockId: 2, kind: 'surge' }],
        },
      ]);
      expect(of(t1, 'BonusAwarded')).toEqual([
        { source: 'surge', blockId: 3, waveIndex: 1, basis: 8, points: 8 },
        { source: 'surge', blockId: 5, waveIndex: 1, basis: 8, points: 8 },
        { source: 'resonance', blockId: null, waveIndex: 1, basis: 2, points: 16 },
        { source: 'surge', blockId: 2, waveIndex: 2, basis: 24, points: 24 },
      ]);
      expect(of(t1, 'SpecialFizzled')).toEqual([]);
      expect(run.final.score).toBe(88);
      expect(run.final.rowsClearedTotal).toBe(2);
    },
  },
  {
    name: 'magnet-wave2',
    description:
      'Magnet (row 8, anchor 3) pulls bar 6 in row 7 from x 0 to 3, over the row-9 gap; gravity drops it into row 9, which clears as wave 2 (24 points).',
    specRefs: ['CR-004 §5.9', 'CR-004 §3.4', 'CR-003'],
    bars: [
      bar(1, 0, 9, 3, 0),
      bar(2, 4, 9, 4, 1),
      bar(3, 0, 8, 2, 2),
      bar(4, 2, 8, 3, 3, 'magnet'),
      bar(5, 5, 8, 2, 4),
      bar(6, 0, 7, 1, 0),
      bar(7, 6, 7, 1, 1),
    ],
    previews: [ROW_B],
    moves: [[7, 7]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'BarsPulled')).toEqual([
        {
          blockId: 4,
          depth: 1,
          waveIndex: 1,
          row: 7,
          anchorX: 3,
          moves: [{ blockId: 6, fromX: 0, toX: 3 }],
        },
      ]);
      expect(
        of(t1, 'RowsCleared').map((e) => [
          e.waveIndex,
          e.rowIndices,
          e.removedBarIds,
          e.pointsAwarded,
        ]),
      ).toEqual([
        [1, [8], [3, 4, 5, 7], 8],
        [2, [9], [1, 2, 6], 24],
      ]);
      expect(run.final.score).toBe(32);
    },
  },
  {
    name: 'drill-cascade',
    description:
      'Drill (row 7) hits bar 4 below it in columns 2 and 3; bar 10 then falls three rows into the row-9 gap and row 9 clears as wave 2 (24 points).',
    specRefs: ['CR-004 §5.6', 'CR-004 §3.4', 'CR-003'],
    bars: [
      bar(1, 0, 9, 3, 0),
      bar(2, 4, 9, 4, 1),
      bar(3, 0, 8, 1, 2),
      bar(4, 2, 8, 2, 3),
      bar(5, 4, 8, 4, 4),
      bar(6, 0, 7, 2, 0),
      bar(7, 2, 7, 2, 1, 'drill'),
      bar(8, 4, 7, 2, 2),
      bar(9, 7, 7, 1, 3),
      bar(10, 3, 6, 1, 4),
      bar(11, 5, 6, 1, 0),
    ],
    previews: [ROW_B],
    moves: [[11, 6]],
    check: (run) => {
      const [t1] = run.steps;
      expect(of(t1, 'SpecialTargeted').map((e) => [e.area, e.targetBarIds])).toEqual([
        [
          {
            shape: 'drill',
            columns: [2, 3],
            hits: [
              { column: 2, blockId: 4, row: 8 },
              { column: 3, blockId: 4, row: 8 },
            ],
            fallback: null,
          },
          [4],
        ],
      ]);
      expect(
        of(t1, 'RowsCleared').map((e) => [
          e.waveIndex,
          e.rowIndices,
          e.removedBarIds,
          e.pointsAwarded,
        ]),
      ).toEqual([
        [1, [7], [6, 7, 8, 9, 11], 8],
        [2, [9], [1, 2, 10], 24],
      ]);
      expect(run.final.score).toBe(32);
    },
  },
  {
    name: 'guardian-save-loss',
    description:
      'Guardian charged in turn 1; in turn 2 the tower reaches row 0 and the charge saves the run (bar 12 removed); in turn 3 the tower reaches row 0 again with no charge and the run ends.',
    specRefs: ['CR-004 §5.10', 'CR-004 §6', '02 R08'],
    bars: [
      bar(1, 0, 9, 1, 0),
      bar(2, 1, 9, 3, 1, 'guardian'),
      bar(3, 4, 9, 3, 2),
      bar(4, 6, 8, 1, 3),
      ...tower(5, 8, 1),
    ],
    previews: [ROW_B, ROW_B],
    moves: [
      [4, 7],
      [15, 6],
      [14, 4],
    ],
    check: (run) => {
      const [t1, t2, t3] = run.steps;
      expect(of(t1, 'GuardianCharged')).toEqual([{ blockId: 2, depth: 1, waveIndex: 1 }]);
      expect(of(t2, 'GuardianSpent')).toEqual([{ removedBarIds: [12] }]);
      expect(of(t2, 'GameEnded')).toEqual([]);
      expect(of(t3, 'GuardianSpent')).toEqual([]);
      expect(of(t3, 'GameEnded')).toEqual([{ reason: 'TOP_ROW_OCCUPIED' }]);
      expect(run.final).toMatchObject({ phase: 'GAME_OVER', guardianCharges: 0, score: 8 });
    },
  },
];

function cr004Replay(sc: Cr004Scenario): void {
  const runId = `cr004-${sc.name}`;
  const bars = [...sc.bars].sort((a, b) => a.id - b.id);
  const initial: GameState = {
    schemaVersion: 2,
    rulesVersion: '2.2',
    balanceVersion: '2.2',
    runId,
    seed: 4,
    prngState: { algorithm: 'sfc32', words: [1, 2, 3, 4] },
    phase: 'READY',
    turnNumber: 0,
    bars,
    nextRow: { previewId: 1, bars: sc.nextRow ?? ROW_A },
    score: 0,
    rowsClearedTotal: 0,
    level: 1,
    gameOverReason: null,
    nextBarId: Math.max(...bars.map((b) => b.id)) + 1,
    nextPreviewId: 2,
    unlockBaseRows: 27,
    guardianCharges: 0,
  };
  const valid = validateGameState(initial);
  if (!valid.ok) throw new Error(`${runId} initial state: ${valid.issues.join('; ')}`);
  const engine = createEngine(fixturePreviewSource(sc.previews, initial.nextPreviewId));
  let state = initial;
  const steps: ReplayStep[] = [];
  for (const [blockId, targetX] of sc.moves) {
    const next = apply(engine, state, {
      type: 'SubmitMove',
      runId,
      expectedTurn: state.turnNumber,
      blockId,
      targetX,
    });
    expect(next.step.status, `${runId} turn ${state.turnNumber + 1}`).toBe('accepted');
    const transcript = validateTranscript(next.step.events);
    if (!transcript.ok) throw new Error(`${runId}: ${transcript.issues.join('; ')}`);
    steps.push(next.step);
    state = next.state;
  }
  sc.check({ steps, final: state });
  // F-03 and S-6: the score is exactly the sum of every ScoreChanged delta
  const deltas = steps.flatMap((s) => of(s, 'ScoreChanged')).reduce((n, e) => n + e.delta, 0);
  expect(state.score).toBe(deltas);
  write({
    fixtureId: `replay.cr004-${sc.name}`,
    contractsVersion: CONTRACTS_VERSION,
    kind: 'replay',
    normative: true,
    specRefs: [...sc.specRefs],
    description: sc.description,
    notes: CR004_NOTES,
    data: {
      previewSource: 'fixture',
      initialState: initial,
      previews: sc.previews.map((row) => [...row]),
      steps,
      finalState: state,
    },
  });
}

it('writes the CR-004 special-block replays (hand-derived outcomes)', () => {
  for (const scenario of CR004_SCENARIOS) cr004Replay(scenario);
});

/** Seeded unlock runs (CR-004 §11.3): NewRun + the first legal move, as the Gate 3 runs. */
// The same seed for both, so the recorded unlockBaseRows is the only difference at NewRun.
const SEED_UNLOCK_27 = 11;
const SEED_UNLOCK_0 = 11;
const TURNS_UNLOCK = 60;

it('writes the CR-004 seeded unlock replays', () => {
  const runs: [string, number, number, number, string][] = [
    [
      'replay.cr004-unlock-27',
      SEED_UNLOCK_27,
      27,
      TURNS_UNLOCK,
      'unlockBaseRows 27: every kind is unlocked from NewRun (Guardian subject to its gates).',
    ],
    [
      'replay.cr004-unlock-0',
      SEED_UNLOCK_0,
      0,
      TURNS_UNLOCK,
      'unlockBaseRows 0: only Spark at first; kinds unlock every 3 cleared rows of this run.',
    ],
  ];
  for (const [fixtureId, seed, base, maxTurns, description] of runs) {
    const runId = fixtureId.replace('replay.', '');
    const { steps, state } = seededRun(seed, runId, maxTurns, () => [], base);
    // Every decorated preview uses only kinds unlocked at min(27, base + rows cleared so far)
    let rows = 0;
    const seen = new Set<SpecialKind>();
    for (const step of steps) {
      rows += of(step, 'RowsCleared').reduce((n, e) => n + e.rowIndices.length, 0);
      const allowed = unlockedKinds(Math.min(27, base + rows));
      for (const locked of of(step, 'PreviewLocked')) {
        for (const s of locked.rowDefinition.bars) {
          if (s.special === undefined) continue;
          expect(allowed).toContain(s.special);
          seen.add(s.special);
        }
      }
    }
    // Both runs show a kind beyond Spark; with base 27 one that this run's own rows never unlock
    expect(
      [...seen].some((k) => k !== 'spark'),
      `${fixtureId}: kinds beyond Spark`,
    ).toBe(true);
    if (base === 27) {
      const own = unlockedKinds(state.rowsClearedTotal);
      expect([...seen].some((k) => !own.includes(k))).toBe(true);
    }
    write({
      fixtureId,
      contractsVersion: CONTRACTS_VERSION,
      kind: 'replay',
      normative: false,
      specRefs: ['CR-004 §1.6', 'CR-004 §7', 'ADR-0020', '02 R10', '03 C', '03 D'],
      description: `Seed ${seed} from NewRun with ${description} First legal move (or Advance Row) every turn until GAME_OVER or ${maxTurns} turns; ends at turn ${state.turnNumber}, ${state.phase}.`,
      notes:
        'CR-004 WU7 seeded golden replay: regression baseline for decoration and unlocks ' +
        '(unlockBaseRows recorded in NewRun). The writer checks that every decorated preview ' +
        'uses only unlocked kinds; all other values are engine output, not spec-derived.',
      data: {
        previewSource: 'seeded',
        initialState: null,
        previews: [],
        steps,
        finalState: state,
      },
    });
  }
});
