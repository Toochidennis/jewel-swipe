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
  type ContractFixture,
  type GameCommand,
  type GameEvent,
  type GameState,
  type ReplayData,
  type ReplayStep,
} from '@prismline/game-contracts';
import { createEngine, fixturePreviewSource, type Engine } from '@prismline/game-engine';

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
  const files = readdirSync(dir).filter((f) => f.startsWith('replay.') && f.endsWith('.json'));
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
) {
  const engine = createEngine();
  const opening = apply(engine, null, {
    type: 'NewRun',
    runId,
    seed,
    rulesVersion: '2.2',
    balanceVersion: '2.2',
    unlockBaseRows: 0,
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
