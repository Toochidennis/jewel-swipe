/**
 * Seed simulation (07 Gate 3 "10,000 seeds"; C-18). Not part of `npm test`.
 * Run with `npm run simulate:seeds` (all shards in parallel, then merge).
 *
 * Protocol (documented in reports/PHASE_3_GATE_REPORT.md):
 * - seeds SIM_FROM..SIM_TO−1 (default 1..10000 overall), one run each from NewRun;
 * - policy: a uniformly random legal move, drawn from a separate sfc32 stream seeded with
 *   seed XOR 0x5eed1e55, so the policy never touches the gameplay PRNG; Advance Row on a
 *   deadlock;
 * - a run ends at GAME_OVER or after SIM_TURN_CAP accepted turns (default 300);
 * - every NewRun and turn is checked with the contract validators, cell conservation and
 *   the level formula; every locked preview's geometry is counted;
 * - every 100th seed is replayed twice more: straight (determinism) and with a JSON
 *   save/restore by a fresh engine before every turn (RNG-03).
 * Measured values only: nothing here is a pass/fail threshold except validity failures.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  BOARD_WIDTH,
  canonicalJson,
  stateChecksum,
  validateGameState,
  validateRowDefinition,
  validateRunStart,
  validateTranscript,
  type GameCommand,
  type GameEvent,
  type GameState,
  type RowDefinition,
} from '@prismline/game-contracts';
import { createEngine, type Engine } from '@prismline/game-engine';
import { seedPrng, uniformInt } from '../../packages/game-engine/src/prng';

const OUT_DIR = join('reports', 'logs', 'PHASE_3', 'simulation');
const env = (name: string, fallback: number) => Number(process.env[name] ?? fallback);
const FROM = env('SIM_FROM', 1);
const TO = env('SIM_TO', 10001);
const TURN_CAP = env('SIM_TURN_CAP', 300);

type Histogram = Record<string, number>;
const bump = (h: Histogram, key: string | number, by = 1) => {
  h[key] = (h[key] ?? 0) + by;
};

interface Stats {
  seeds: number;
  failures: string[];
  startBoardValid: number;
  runsEndedGameOver: number;
  runsCapped: number;
  turns: number;
  slides: number;
  advances: number;
  deadlocksDetected: number;
  runsWithDeadlock: number;
  turnsWithClear: number;
  clearTypes: Histogram; // single | multi (one wave, ≥2 rows) | cascade (≥2 waves)
  wavesPerClearingTurn: Histogram;
  rowsCleared: number;
  levelUps: number;
  previews: number;
  previewGrammarValid: number;
  previewGaps: Histogram;
  previewBarLengths: Histogram;
  previewBarsPerRow: Histogram;
  gameOverTurn: Histogram;
  finalScore: Histogram; // bucketed by 500
  finalLevel: Histogram;
  turnMs: Histogram; // bucketed: <1, <2, <5, <10, <20, <50, <100, <200, ≥200
  maxTurnMs: number;
  totalTurnMs: number;
  reproducibilityChecked: number;
  reproducibilityMatched: number;
  saveRestoreChecked: number;
  saveRestoreMatched: number;
}

const empty = (): Stats => ({
  seeds: 0,
  failures: [],
  startBoardValid: 0,
  runsEndedGameOver: 0,
  runsCapped: 0,
  turns: 0,
  slides: 0,
  advances: 0,
  deadlocksDetected: 0,
  runsWithDeadlock: 0,
  turnsWithClear: 0,
  clearTypes: {},
  wavesPerClearingTurn: {},
  rowsCleared: 0,
  levelUps: 0,
  previews: 0,
  previewGrammarValid: 0,
  previewGaps: {},
  previewBarLengths: {},
  previewBarsPerRow: {},
  gameOverTurn: {},
  finalScore: {},
  finalLevel: {},
  turnMs: {},
  maxTurnMs: 0,
  totalTurnMs: 0,
  reproducibilityChecked: 0,
  reproducibilityMatched: 0,
  saveRestoreChecked: 0,
  saveRestoreMatched: 0,
});

const MS_BUCKETS = [1, 2, 5, 10, 20, 50, 100, 200];
const msBucket = (ms: number) => {
  const limit = MS_BUCKETS.find((b) => ms < b);
  return limit === undefined ? '>=200' : `<${limit}`;
};
const cells = (s: GameState) => s.bars.reduce((n, b) => n + b.length, 0);

function countPreview(stats: Stats, row: RowDefinition): void {
  stats.previews++;
  if (validateRowDefinition(row).ok) stats.previewGrammarValid++;
  const filled = row.bars.reduce((n, b) => n + b.length, 0);
  bump(stats.previewGaps, BOARD_WIDTH - filled);
  bump(stats.previewBarsPerRow, row.bars.length);
  for (const b of row.bars) bump(stats.previewBarLengths, b.length);
}

const newRunCommand = (seed: number): GameCommand => ({
  type: 'NewRun',
  runId: `sim-${seed}`,
  seed,
  rulesVersion: '2.1',
  balanceVersion: '2.1',
  unlockBaseRows: 0, // CR-004 WU1 stub until the UI profile lands (ADR-0020)
});

/** Plays one run; returns the per-step checksums (for the reproducibility checks). */
function play(
  seed: number,
  stats: Stats | null,
  restoreEachTurn = false,
): { checksums: string[]; final: GameState } {
  let engine: Engine = createEngine();
  const opening = engine.newRun(newRunCommand(seed) as never);
  if (opening.status !== 'accepted') throw new Error(`seed ${seed}: NewRun rejected`);
  let state = opening.state;
  const fail = (m: string) => stats?.failures.push(`seed ${seed} turn ${state.turnNumber}: ${m}`);
  if (stats) {
    if (validateGameState(state).ok && validateRunStart(opening.events).ok) stats.startBoardValid++;
    else fail('invalid NewRun state or events');
    if (state.nextRow) countPreview(stats, state.nextRow);
  }
  const checksums = [stateChecksum(state)];
  let policy = seedPrng((seed ^ 0x5eed1e55) >>> 0);
  let sawDeadlock = false;

  while (state.phase === 'READY' && state.turnNumber < TURN_CAP) {
    if (restoreEachTurn) {
      engine = createEngine();
      const restored = engine.restoreRun(
        JSON.parse(JSON.stringify(engine.getStateSnapshot(state))),
      );
      if (restored.status !== 'ok') throw new Error(`seed ${seed}: restore failed`);
      state = restored.state;
    }
    const moves = engine.enumerateLegalMoves(state);
    let command: GameCommand;
    if (moves.length === 0) {
      command = { type: 'AdvanceRow', runId: state.runId, expectedTurn: state.turnNumber };
    } else {
      let index: number;
      [index, policy] = uniformInt(policy, moves.length);
      const move = moves[index] as (typeof moves)[number];
      command = { type: 'SubmitMove', runId: state.runId, expectedTurn: state.turnNumber, ...move };
    }
    const before = state;
    const started = performance.now();
    const result =
      command.type === 'SubmitMove'
        ? engine.submitMove(state, command)
        : engine.advanceRow(state, command);
    const ms = performance.now() - started;
    if (result.status !== 'accepted') throw new Error(`seed ${seed}: policy command rejected`);
    state = result.state;
    checksums.push(stateChecksum(state));
    if (!stats) continue;

    stats.turns++;
    stats.totalTurnMs += ms;
    stats.maxTurnMs = Math.max(stats.maxTurnMs, ms);
    bump(stats.turnMs, msBucket(ms));
    if (command.type === 'SubmitMove') stats.slides++;
    else stats.advances++;
    if (!validateTranscript(result.events).ok) fail('invalid transcript');
    if (!validateGameState(state).ok) fail('invalid state');
    checkTurn(stats, before, state, result.events, fail);
    if (result.events.some((e) => e.type === 'DeadlockDetected')) {
      stats.deadlocksDetected++;
      sawDeadlock = true;
    }
    if (state.nextRow) countPreview(stats, state.nextRow);
  }

  if (stats) {
    stats.seeds++;
    if (state.phase === 'GAME_OVER') {
      stats.runsEndedGameOver++;
      bump(stats.gameOverTurn, state.turnNumber);
    } else stats.runsCapped++;
    if (sawDeadlock) stats.runsWithDeadlock++;
    bump(stats.finalScore, `${Math.floor(state.score / 500) * 500}`);
    bump(stats.finalLevel, state.level);
  }
  return { checksums, final: state };
}

function checkTurn(
  stats: Stats,
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  fail: (m: string) => void,
): void {
  const waves = events.filter((e) => e.type === 'RowsCleared');
  const rows = waves.reduce((n, e) => n + e.payload.rowIndices.length, 0);
  const inserted = events.find((e) => e.type === 'RowInserted');
  const insertedCells = inserted ? inserted.payload.bars.reduce((n, b) => n + b.length, 0) : 0;
  if (cells(after) !== cells(before) + insertedCells - BOARD_WIDTH * rows)
    fail('cells not conserved');
  if (after.rowsClearedTotal !== before.rowsClearedTotal + rows) fail('row total');
  if (after.level !== 1 + Math.floor(after.rowsClearedTotal / 10)) fail('level formula');
  if (after.level > before.level) stats.levelUps++;
  if (waves.length > 0) {
    stats.turnsWithClear++;
    stats.rowsCleared += rows;
    bump(stats.wavesPerClearingTurn, waves.length);
    const first = waves[0];
    const type =
      waves.length > 1
        ? 'cascade'
        : first && first.payload.rowIndices.length > 1
          ? 'multi'
          : 'single';
    bump(stats.clearTypes, type);
  }
}

it(`simulates seeds ${FROM}..${TO - 1}`, () => {
  const stats = empty();
  const started = performance.now();
  for (let seed = FROM; seed < TO; seed++) {
    const first = play(seed, stats);
    if (seed % 100 === 0) {
      stats.reproducibilityChecked++;
      const again = play(seed, null);
      if (canonicalJson(again) === canonicalJson(first)) stats.reproducibilityMatched++;
      else stats.failures.push(`seed ${seed}: not reproducible`);
      stats.saveRestoreChecked++;
      const resumed = play(seed, null, true);
      if (canonicalJson(resumed) === canonicalJson(first)) stats.saveRestoreMatched++;
      else stats.failures.push(`seed ${seed}: save/restore diverged`);
    }
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const shard = {
    from: FROM,
    to: TO,
    turnCap: TURN_CAP,
    wallSeconds: (performance.now() - started) / 1000,
    stats,
  };
  writeFileSync(
    join(OUT_DIR, `shard-${FROM}-${TO - 1}.json`),
    `${JSON.stringify(shard, null, 2)}\n`,
  );
  expect(stats.failures).toEqual([]);
});

/** Merges every shard file into simulation.json (`SIM_MERGE=1`). */
it.runIf(process.env.SIM_MERGE === '1')('merges shards', () => {
  const shards = readdirSync(OUT_DIR)
    .filter((f) => f.startsWith('shard-'))
    .map(
      (f) =>
        JSON.parse(readFileSync(join(OUT_DIR, f), 'utf8')) as {
          from: number;
          to: number;
          turnCap: number;
          wallSeconds: number;
          stats: Stats;
        },
    );
  const total = empty();
  for (const { stats } of shards) {
    for (const [k, v] of Object.entries(stats) as [keyof Stats, Stats[keyof Stats]][]) {
      if (k === 'maxTurnMs') total.maxTurnMs = Math.max(total.maxTurnMs, v as number);
      else if (k === 'failures') total.failures.push(...(v as string[]));
      else if (typeof v === 'number') (total[k] as number) += v;
      else
        for (const [key, n] of Object.entries(v as Histogram)) bump(total[k] as Histogram, key, n);
    }
  }
  const ranges = shards
    .map((s) => [s.from, s.to - 1])
    .sort((a, b) => (a[0] as number) - (b[0] as number));
  writeFileSync(
    join('reports', 'logs', 'PHASE_3', 'simulation.json'),
    `${JSON.stringify({ shards: ranges, turnCap: shards[0]?.turnCap, shardWallSeconds: shards.map((s) => s.wallSeconds), stats: total }, null, 2)}\n`,
  );
  expect(total.failures).toEqual([]);
});
