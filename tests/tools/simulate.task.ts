/**
 * Seed simulation (07 Gate 3 "10,000 seeds"; C-18; CR-004 §11.4). Not part of `npm test`.
 * Run with `scripts/simulate-seeds.sh` (all shards in parallel, then merge).
 *
 * Parameters (environment variables, CR-004 §11.4):
 * - SIM_POLICY: `random` (default) | `greedy1`;
 * - SIM_BASE_ROWS: the NewRun `unlockBaseRows`, default 0 (ADR-0020);
 * - SIM_OUT: output directory, default reports/logs/CR004/<policy>-<rules>-base<rows>/;
 * - SIM_FROM, SIM_TO: seeds SIM_FROM..SIM_TO−1 (default 1..10000);
 * - SIM_TURN_CAP: a run ends at GAME_OVER or after this many accepted turns (default 300).
 * The rules and balance versions are read from the engine's contract and written out.
 *
 * Protocol (documented in reports/PHASE_3_GATE_REPORT.md; policies per CR-004 §11.4):
 * - one run per seed from NewRun; Advance Row on a deadlock;
 * - random: a uniformly random legal move, drawn from a separate sfc32 stream seeded with
 *   seed XOR 0x5eed1e55, so the policy never touches the gameplay PRNG;
 * - greedy1: every legal move is played with `playTurn` on a copy (no recording, the run's
 *   Guardian charge); most rows cleared, then the lowest stack height, then canonical order;
 * - every NewRun and turn is checked with the contract validators, cell conservation (rows
 *   cleared, effect removals, Guardian spend), the score sum and the level formula; every
 *   locked preview's geometry is counted; every preview the generator produces is timed;
 * - every 100th seed is replayed twice more: straight (determinism) and with a JSON
 *   save/restore by a fresh engine before every turn (RNG-03).
 * Measured values only: nothing here is a pass/fail threshold except validity failures.
 *
 * Metric definitions (summary in simulation.json):
 * - spawned: special bars inserted on the board; activated: SpecialActivated (any depth);
 *   activation rate = activated / spawned per kind;
 * - fizzle rate per kind = SpecialFizzled with NO_TARGET or CAP_REACHED / activated;
 *   DEPTH_LIMIT and GUARDIAN fizzles (never activated) are counted per kind;
 * - bonus share = Σ BonusAwarded.points / final score per run (0 when the score is 0);
 * - turns after a save = accepted turns from a GuardianSpent turn to the end of the run.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  BALANCE_VERSION,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  canonicalJson,
  RULES_VERSION,
  SPECIAL_KINDS,
  stateChecksum,
  validateGameState,
  validateRowDefinition,
  validateRunStart,
  validateTranscript,
  type GameCommand,
  type GameEvent,
  type GameState,
  type LegalMove,
  type RowDefinition,
} from '@prismline/game-contracts';
import {
  createEngine,
  seededPreviewSource,
  type Engine,
  type PreviewSource,
} from '@prismline/game-engine';
import { seedPrng, uniformInt } from '../../packages/game-engine/src/prng';
import { playTurn } from '../../packages/game-engine/src/turn';
import { Transcript } from '../../packages/game-engine/src/transcript';
import {
  bump,
  greedyChoice,
  mergeInto,
  msKey,
  percentile,
  runsToReach,
  unlockReach,
  UNLOCK_MAX,
  type Histogram,
} from './sim-lib';

const env = (name: string, fallback: number) => Number(process.env[name] ?? fallback);
const POLICY = process.env.SIM_POLICY ?? 'random';
if (POLICY !== 'random' && POLICY !== 'greedy1') throw new Error(`SIM_POLICY ${POLICY}`);
const BASE_ROWS = env('SIM_BASE_ROWS', 0);
const OUT_DIR =
  process.env.SIM_OUT ??
  join('reports', 'logs', 'CR004', `${POLICY}-${RULES_VERSION}-base${BASE_ROWS}`);
const SHARD_DIR = join(OUT_DIR, 'shards');
const FROM = env('SIM_FROM', 1);
const TO = env('SIM_TO', 10001);
const TURN_CAP = env('SIM_TURN_CAP', 300);
const REMOVAL_KINDS = ['beam', 'nova', 'comet', 'drill', 'prism', 'magnet'] as const;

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
  waves: number;
  rowsCleared: number;
  levelUps: number;
  previews: number;
  previewGrammarValid: number;
  previewGaps: Histogram;
  previewBarLengths: Histogram;
  previewBarsPerRow: Histogram;
  gameOverTurn: Histogram;
  runLength: Histogram; // accepted turns per run (capped runs count at the cap)
  rowsPerRun: Histogram;
  finalScore: Histogram; // bucketed by 500
  finalLevel: Histogram;
  turnMs: Histogram; // bucketed: <1, <2, <5, <10, <20, <50, <100, <200, ≥200
  maxTurnMs: number;
  totalTurnMs: number;
  previewMs: Histogram; // per generated preview, 10 µs units (msKey)
  scorePoints: number;
  bonusPoints: number;
  bonusBySource: Histogram;
  bonusSharePermille: Histogram; // per run
  spawned: Histogram; // by kind
  activated: Histogram; // by kind
  activatedDepth2: number;
  fizzles: Histogram; // `${kind}:${reason}`
  resonance: number;
  guardianCharged: number;
  guardianSpent: number;
  turnsAfterSave: Histogram;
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
  waves: 0,
  rowsCleared: 0,
  levelUps: 0,
  previews: 0,
  previewGrammarValid: 0,
  previewGaps: {},
  previewBarLengths: {},
  previewBarsPerRow: {},
  gameOverTurn: {},
  runLength: {},
  rowsPerRun: {},
  finalScore: {},
  finalLevel: {},
  turnMs: {},
  maxTurnMs: 0,
  totalTurnMs: 0,
  previewMs: {},
  scorePoints: 0,
  bonusPoints: 0,
  bonusBySource: {},
  bonusSharePermille: {},
  spawned: {},
  activated: {},
  activatedDepth2: 0,
  fizzles: {},
  resonance: 0,
  guardianCharged: 0,
  guardianSpent: 0,
  turnsAfterSave: {},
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
const height = (bars: GameState['bars']) =>
  bars.length === 0 ? 0 : BOARD_HEIGHT - Math.min(...bars.map((b) => b.y));

/** Times every preview the generator produces while `previewTimes` is set. */
let previewTimes: Histogram | null = null;
const timedSource: PreviewSource = (request) => {
  if (!previewTimes) return seededPreviewSource(request);
  const started = performance.now();
  const response = seededPreviewSource(request);
  bump(previewTimes, msKey(performance.now() - started));
  return response;
};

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
  rulesVersion: RULES_VERSION,
  balanceVersion: BALANCE_VERSION,
  unlockBaseRows: BASE_ROWS,
});

/** Greedy-1 (§11.4): each legal move played on a copy with `playTurn`, no recording. */
function greedyMove(state: GameState, moves: readonly LegalMove[]): LegalMove {
  const preview = state.nextRow as RowDefinition;
  const outcomes = moves.map((m) => {
    const t = new Transcript(state.turnNumber + 1, 0, false, state.guardianCharges);
    const action = { kind: 'slide', blockId: m.blockId, targetX: m.targetX } as const;
    const after = playTurn(state.bars, action, preview, state.nextBarId, t).bars;
    return { rows: t.rowsCleared, height: height(after) };
  });
  return moves[greedyChoice(outcomes)] as LegalMove;
}

/** Plays one run; returns the per-step checksums (for the reproducibility checks). */
function play(
  seed: number,
  stats: Stats | null,
  restoreEachTurn = false,
): { checksums: string[]; final: GameState } {
  previewTimes = stats ? stats.previewMs : null;
  let engine: Engine = createEngine(timedSource);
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
  let runBonus = 0;
  const saveTurns: number[] = [];

  while (state.phase === 'READY' && state.turnNumber < TURN_CAP) {
    if (restoreEachTurn) {
      engine = createEngine(timedSource);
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
      let move: LegalMove;
      if (POLICY === 'greedy1') move = greedyMove(state, moves);
      else {
        let index: number;
        [index, policy] = uniformInt(policy, moves.length);
        move = moves[index] as LegalMove;
      }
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
    runBonus += countSpecials(stats, result.events);
    if (result.events.some((e) => e.type === 'GuardianSpent')) saveTurns.push(state.turnNumber);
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
    bump(stats.runLength, state.turnNumber);
    bump(stats.rowsPerRun, state.rowsClearedTotal);
    bump(stats.finalScore, `${Math.floor(state.score / 500) * 500}`);
    bump(stats.finalLevel, state.level);
    stats.scorePoints += state.score;
    bump(
      stats.bonusSharePermille,
      state.score === 0 ? 0 : Math.round((1000 * runBonus) / state.score),
    );
    for (const turn of saveTurns) bump(stats.turnsAfterSave, state.turnNumber - turn);
  }
  previewTimes = null;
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
  const insertedBars = inserted ? inserted.payload.bars : [];
  const insertedCells = insertedBars.reduce((n, b) => n + b.length, 0);
  // Bars removed by effects or the Guardian spend (CR-004 §5, §6) leave whole.
  const lengths = new Map([...before.bars, ...insertedBars].map((b) => [b.id, b.length]));
  const removedIds = events.flatMap((e) =>
    e.type === 'BarsRemovedByEffect'
      ? e.payload.removals.map((r) => r.blockId)
      : e.type === 'GuardianSpent'
        ? e.payload.removedBarIds
        : [],
  );
  const removedCells = removedIds.reduce((n, id) => n + (lengths.get(id) ?? NaN), 0);
  if (cells(after) !== cells(before) + insertedCells - BOARD_WIDTH * rows - removedCells)
    fail('cells not conserved');
  const delta = events.reduce((n, e) => (e.type === 'ScoreChanged' ? n + e.payload.delta : n), 0);
  if (after.score !== before.score + delta) fail('score is not the sum of ScoreChanged');
  if (after.rowsClearedTotal !== before.rowsClearedTotal + rows) fail('row total');
  if (after.level !== 1 + Math.floor(after.rowsClearedTotal / 10)) fail('level formula');
  if (after.level > before.level) stats.levelUps++;
  if (waves.length > 0) {
    stats.turnsWithClear++;
    stats.waves += waves.length;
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

/** Counts the CR-004 special events of one turn; returns the bonus points awarded. */
function countSpecials(stats: Stats, events: readonly GameEvent[]): number {
  let bonus = 0;
  for (const e of events) {
    if (e.type === 'RowInserted') {
      for (const b of e.payload.bars) if (b.special) bump(stats.spawned, b.special);
    } else if (e.type === 'SpecialActivated') {
      bump(stats.activated, e.payload.kind);
      if (e.payload.depth === 2) stats.activatedDepth2++;
    } else if (e.type === 'SpecialFizzled') {
      bump(stats.fizzles, `${e.payload.kind}:${e.payload.reason}`);
    } else if (e.type === 'BonusAwarded') {
      bonus += e.payload.points;
      bump(stats.bonusBySource, e.payload.source);
      if (e.payload.source === 'resonance') stats.resonance++;
    } else if (e.type === 'GuardianCharged') stats.guardianCharged++;
    else if (e.type === 'GuardianSpent') stats.guardianSpent++;
  }
  stats.bonusPoints += bonus;
  return bonus;
}

const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

/** The CR-004 §11.4 metrics, derived from the merged counts. */
function summarize(s: Stats) {
  const n = (h: Histogram, k: string) => h[k] ?? 0;
  const activations = Object.values(s.activated).reduce((a, b) => a + b, 0);
  const medianRows = percentile(s.rowsPerRun, 0.5);
  const ms = (p: number) => {
    const key = percentile(s.previewMs, p);
    return key === null ? null : key / 100;
  };
  const share = (p: number) => {
    const permille = percentile(s.bonusSharePermille, p);
    return permille === null ? null : permille / 1000;
  };
  return {
    validityFailures: s.failures.length,
    runLength: {
      p10: percentile(s.runLength, 0.1),
      p50: percentile(s.runLength, 0.5),
      p90: percentile(s.runLength, 0.9),
    },
    rowsPerRun: {
      p10: percentile(s.rowsPerRun, 0.1),
      p50: medianRows,
      p90: percentile(s.rowsPerRun, 0.9),
    },
    bonusShare: {
      median: share(0.5),
      p90: share(0.9),
      overall: ratio(s.bonusPoints, s.scorePoints),
    },
    specials: Object.fromEntries(
      SPECIAL_KINDS.map((k) => [
        k,
        {
          spawnedPerRun: ratio(n(s.spawned, k), s.seeds),
          activatedPerRun: ratio(n(s.activated, k), s.seeds),
          activationRate: ratio(n(s.activated, k), n(s.spawned, k)),
          depthLimitFizzles: n(s.fizzles, `${k}:DEPTH_LIMIT`),
          guardianFizzles: n(s.fizzles, `${k}:GUARDIAN`),
        },
      ]),
    ),
    removalFizzles: Object.fromEntries(
      REMOVAL_KINDS.map((k) => [
        k,
        {
          noTargetRate: ratio(n(s.fizzles, `${k}:NO_TARGET`), n(s.activated, k)),
          capReachedRate: ratio(n(s.fizzles, `${k}:CAP_REACHED`), n(s.activated, k)),
          fizzleRate: ratio(
            n(s.fizzles, `${k}:NO_TARGET`) + n(s.fizzles, `${k}:CAP_REACHED`),
            n(s.activated, k),
          ),
        },
      ]),
    ),
    depth2Rate: ratio(s.activatedDepth2, activations),
    resonance: { perRun: ratio(s.resonance, s.seeds), perWave: ratio(s.resonance, s.waves) },
    unlockReach: unlockReach(s.rowsPerRun, BASE_ROWS),
    runsToReach27AtMedianRows:
      medianRows === null ? null : runsToReach(UNLOCK_MAX, medianRows, BASE_ROWS),
    guardian: {
      charges: s.guardianCharged,
      saves: s.guardianSpent,
      turnsAfterSave: {
        p50: percentile(s.turnsAfterSave, 0.5),
        p90: percentile(s.turnsAfterSave, 0.9),
      },
    },
    generatorMsPerPreview: {
      p50: ms(0.5),
      p99: ms(0.99),
      samples: Object.values(s.previewMs).reduce((a, b) => a + b, 0),
    },
  };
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
  mkdirSync(SHARD_DIR, { recursive: true });
  const shard = {
    from: FROM,
    to: TO,
    turnCap: TURN_CAP,
    wallSeconds: (performance.now() - started) / 1000,
    stats,
  };
  writeFileSync(
    join(SHARD_DIR, `shard-${FROM}-${TO - 1}.json`),
    `${JSON.stringify(shard, null, 2)}\n`,
  );
  expect(stats.failures).toEqual([]);
});

/** Merges every shard file into <SIM_OUT>/simulation.json (`SIM_MERGE=1`). */
it.runIf(process.env.SIM_MERGE === '1')('merges shards', () => {
  const shards = readdirSync(SHARD_DIR)
    .filter((f) => f.startsWith('shard-'))
    .map(
      (f) =>
        JSON.parse(readFileSync(join(SHARD_DIR, f), 'utf8')) as {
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
      else mergeInto(total[k] as Histogram, v as Histogram);
    }
  }
  const ranges = shards
    .map((s) => [s.from, s.to - 1])
    .sort((a, b) => (a[0] as number) - (b[0] as number));
  const output = {
    rulesVersion: RULES_VERSION,
    balanceVersion: BALANCE_VERSION,
    policy: POLICY,
    unlockBaseRows: BASE_ROWS,
    shards: ranges,
    turnCap: shards[0]?.turnCap,
    shardWallSeconds: shards.map((s) => s.wallSeconds),
    summary: summarize(total),
    stats: total,
  };
  writeFileSync(join(OUT_DIR, 'simulation.json'), `${JSON.stringify(output, null, 2)}\n`);
  expect(total.failures).toEqual([]);
});
