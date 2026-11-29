/**
 * The production incoming-row generator (03 C–D), owner-approved rules in ADR-0014.
 *
 * 1. Candidates (03 C, "gaps then bars"): draw the gap count (weights 1:15, 2:55, 3:30),
 *    choose that many distinct empty cells uniformly (partial Fisher–Yates), then split each
 *    filled run into bars by length weights (1:35, 2:35, 3:20, 4:10) restricted to lengths
 *    that fit. A row without a bar of length 1–2 is discarded. Up to 24 distinct rows are
 *    kept from at most 192 draws. Only this sampling consumes the gameplay PRNG.
 * 2. Evaluation (03 D.3, neutral package): on the resolved board, simulate each candidate
 *    against every legal move, or 12 evenly spaced ones in canonical order (Advance Row
 *    when deadlocked), with the real turn physics, stopping after the loss check.
 * 3. Selection (03 D.4–D.5): drop candidates no choice survives (unless none survives),
 *    sort worst→best and take index floor(3(N−1)/5); if none survives take the best.
 * 4. Colour (ADR-0016): styleId = (previewId + bar index) mod 5.
 */
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_SPECIALS,
  SPECIAL_KINDS,
  UNLOCK_ROWS,
  type Bar,
  type BarLength,
  type LegalMove,
  type PrngState,
  type RowSegment,
  type SpecialKind,
} from '@prismline/game-contracts';
import type { PreviewRequest, PreviewSource } from './preview';
import { uniformInt, weightedChoice } from './prng';
import { legalTargets } from './slide';
import { Transcript } from './transcript';
import { playTurn, type Action } from './turn';

export const GENERATOR = {
  candidates: 24,
  maxDraws: 192,
  sampledMoves: 12,
  styles: 5,
  /** Danger reported when no simulated choice survives (worse than any real board). */
  noDanger: BOARD_WIDTH * BOARD_HEIGHT + 1,
  gapWeights: [
    [1, 15],
    [2, 55],
    [3, 30],
  ] as const,
  lengthWeights: [
    [1, 35],
    [2, 35],
    [3, 20],
    [4, 10],
  ] as const,
} as const;

/** Special-block balance (CR-004 §2.2, balance '2.2'; provisional until WU8–WU9 tuning). */
export const SPECIALS = {
  fromPreviewId: 4,
  guardianFromTurn: 30,
  unlockRows: UNLOCK_ROWS,
  weights: {
    spark: 24,
    beam: 14,
    surge: 10,
    nova: 10,
    comet: 8,
    drill: 8,
    bounty: 10,
    prism: 6,
    magnet: 8,
    guardian: 2,
  } satisfies Record<SpecialKind, number>,
} as const;

/** The kinds the engine resolves so far; grows unit by unit to all ten (CR-004 §12). */
export const IMPLEMENTED_KINDS: readonly SpecialKind[] = SPECIAL_KINDS;

/** Chance (‰) that a preview is decorated, by per-run level (CR-004 §2.2). */
export const rowPermille = (level: number): number =>
  Math.min(160, 110 + Math.floor((50 * (Math.min(level, 8) - 1)) / 7));

/**
 * Decoration (CR-004 §7.3), after selection: from preview 4 on, draw A decides whether the
 * row carries a special; if so, and the board holds fewer than 3, draw B picks an eligible
 * kind (unlocked by unlock rows and implemented) and draw C the bar, in x order.
 */
export function decorate(
  row: readonly RowSegment[],
  req: Pick<
    PreviewRequest,
    'previewId' | 'turnNumber' | 'bars' | 'level' | 'unlockRows' | 'guardianCharges'
  >,
  prng: PrngState,
): [readonly RowSegment[], PrngState] {
  if (req.previewId < SPECIALS.fromPreviewId) return [row, prng];
  const [roll, afterA] = uniformInt(prng, 1000);
  if (roll >= rowPermille(req.level)) return [row, afterA];
  if (req.bars.filter((b) => b.special !== undefined).length >= MAX_SPECIALS) return [row, afterA];
  const eligible = IMPLEMENTED_KINDS.filter(
    (k) => UNLOCK_ROWS[k] <= req.unlockRows && !(k === 'guardian' && guardianGated(req)),
  ).map((k) => [k, SPECIALS.weights[k]] as const);
  const [kind, afterB] = weightedChoice(afterA, eligible);
  const [index, afterC] = uniformInt(afterB, row.length);
  return [row.map((s, i) => (i === index ? { ...s, special: kind } : s)), afterC];
}

/**
 * The Guardian waits for turn 30 and never spawns while a charge is banked or a Guardian is
 * on the board (the previous preview is always on the board by now, CR-004 §7.3).
 */
function guardianGated(
  req: Pick<PreviewRequest, 'turnNumber' | 'bars' | 'guardianCharges'>,
): boolean {
  return (
    req.turnNumber < SPECIALS.guardianFromTurn ||
    req.guardianCharges === 1 ||
    req.bars.some((b) => b.special === 'guardian')
  );
}

/** A row shape: bars as `{x, length}`, ascending x. */
export type Shape = readonly { readonly x: number; readonly length: BarLength }[];

export interface Candidate {
  readonly signature: string;
  readonly shape: Shape;
}

export interface Evaluation {
  readonly signature: string;
  /** Simulated choices after which the run continues. */
  readonly survivable: number;
  /** Survivable choices that cleared at least one row. */
  readonly clearing: number;
  /** Lowest [stack height, occupied cells] over survivable choices. */
  readonly danger: readonly [number, number];
}

export const signatureOf = (shape: Shape): string =>
  shape.map((s) => `${s.x}:${s.length}`).join(',');

/** One gaps-then-bars draw; null when the row has no bar of length 1–2 (discarded). */
export function drawRow(state: PrngState): [Shape | null, PrngState] {
  const [gaps, afterGaps] = weightedChoice(state, GENERATOR.gapWeights);
  let prng = afterGaps;
  const cells = Array.from({ length: BOARD_WIDTH }, (_, i) => i);
  for (let i = 0; i < gaps; i++) {
    let j: number;
    [j, prng] = uniformInt(prng, BOARD_WIDTH - i);
    const k = i + j;
    [cells[i], cells[k]] = [cells[k] as number, cells[i] as number];
  }
  const empty = new Set(cells.slice(0, gaps));

  const shape: { x: number; length: BarLength }[] = [];
  let x = 0;
  while (x < BOARD_WIDTH) {
    if (empty.has(x)) {
      x++;
      continue;
    }
    let end = x;
    while (end < BOARD_WIDTH && !empty.has(end)) end++;
    // split the filled run [x, end) into bars
    while (x < end) {
      const room = end - x;
      let length: BarLength;
      [length, prng] = weightedChoice(
        prng,
        GENERATOR.lengthWeights.filter(([l]) => l <= room),
      );
      shape.push({ x, length });
      x += length;
    }
  }
  return [shape.some((s) => s.length <= 2) ? shape : null, prng];
}

/** Up to 24 distinct candidate rows, in draw order, and the advanced PRNG state. */
export function drawCandidates(state: PrngState): [Candidate[], PrngState] {
  let prng = state;
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (
    let draw = 0;
    draw < GENERATOR.maxDraws && candidates.length < GENERATOR.candidates;
    draw++
  ) {
    let shape: Shape | null;
    [shape, prng] = drawRow(prng);
    if (shape === null) continue;
    const signature = signatureOf(shape);
    if (seen.has(signature)) continue;
    seen.add(signature);
    candidates.push({ signature, shape });
  }
  /* c8 ignore next 3 */
  if (candidates.length === 0) {
    throw new Error(`generator produced no valid row in ${GENERATOR.maxDraws} draws`);
  }
  return [candidates, prng];
}

/** All moves if at most 12, else the moves at indices floor(k·N/12), k = 0..11. */
export function sampleMoves(moves: readonly LegalMove[]): readonly LegalMove[] {
  const n = moves.length;
  if (n <= GENERATOR.sampledMoves) return moves;
  return Array.from(
    { length: GENERATOR.sampledMoves },
    (_, k) => moves[Math.floor((k * n) / GENERATOR.sampledMoves)] as LegalMove,
  );
}

/** Legal moves of a board in canonical order (blockId, then targetX). */
function movesOf(bars: readonly Bar[]): LegalMove[] {
  return [...bars]
    .sort((a, b) => a.id - b.id)
    .flatMap((bar) => legalTargets(bars, bar).map((targetX) => ({ blockId: bar.id, targetX })));
}

const lessDanger = (a: readonly [number, number], b: readonly [number, number]): boolean =>
  a[0] !== b[0] ? a[0] < b[0] : a[1] < b[1];

/** The simulated choices for a resolved board: sampled slides, or Advance Row if deadlocked. */
function choicesOf(bars: readonly Bar[]): readonly Action[] {
  const legal = movesOf(bars);
  return legal.length === 0
    ? [{ kind: 'advance' }]
    : sampleMoves(legal).map((m) => ({ kind: 'slide', ...m }));
}

/**
 * Simulates a candidate against the sampled choices of a resolved board (03 D.3). The
 * candidate gets its real colours (CR-004 §7.1 item 3) but no special; specials already on
 * the board run their Effect Phases. No Guardian charge is banked in simulations (item 2).
 */
export function evaluateCandidate(
  bars: readonly Bar[],
  shape: Shape,
  actions: readonly Action[] = choicesOf(bars),
  previewId = 1,
): Evaluation {
  const preview = {
    previewId,
    bars: shape.map((s, i) => ({ ...s, styleId: styleOf(previewId, i) })),
  };
  const firstId = bars.reduce((max, b) => Math.max(max, b.id), 0) + 1;

  let survivable = 0;
  let clearing = 0;
  let danger: readonly [number, number] = [GENERATOR.noDanger, GENERATOR.noDanger];
  for (const action of actions) {
    const t = new Transcript(0, 0, false);
    const after = playTurn(bars, action, preview, firstId, t).bars;
    if (after.some((b) => b.y === 0)) continue;
    survivable++;
    if (t.wave > 0) clearing++;
    const height = after.length === 0 ? 0 : BOARD_HEIGHT - Math.min(...after.map((b) => b.y));
    const cells = after.reduce((sum, b) => sum + b.length, 0);
    if (lessDanger([height, cells], danger)) danger = [height, cells];
  }
  return { signature: signatureOf(shape), survivable, clearing, danger };
}

/** Best-first order: survivable↓, clearing↓, danger↑ (height, then cells), signature↑. */
function bestFirst(a: Evaluation, b: Evaluation): number {
  if (a.survivable !== b.survivable) return b.survivable - a.survivable;
  if (a.clearing !== b.clearing) return b.clearing - a.clearing;
  if (a.danger[0] !== b.danger[0]) return a.danger[0] - b.danger[0];
  if (a.danger[1] !== b.danger[1]) return a.danger[1] - b.danger[1];
  return a.signature < b.signature ? -1 : 1; // candidate signatures are distinct
}

/** The 60th-percentile candidate (03 D.4–D.5), or the best one when none survives. */
export function selectCandidate<E extends Evaluation>(evaluations: readonly E[]): E {
  if (evaluations.length === 0)
    throw new RangeError('selectCandidate needs at least one candidate');
  const ranked = [...evaluations].sort(bestFirst);
  const surviving = ranked.filter((e) => e.survivable > 0);
  if (surviving.length === 0) return ranked[0] as E;
  const worstToBest = surviving.reverse();
  return worstToBest[Math.floor((3 * (worstToBest.length - 1)) / 5)] as E;
}

/** The production PreviewSource: seeded, deterministic, grammar-valid (02 R06, R10). */
export const seededPreviewSource: PreviewSource = (request) => {
  const { previewId, bars, prngState } = request;
  const [candidates, afterDraws] = drawCandidates(prngState);
  const byId = new Map(candidates.map((c) => [c.signature, c.shape]));
  const actions = choicesOf(bars);
  const chosen = selectCandidate(
    candidates.map((c) => evaluateCandidate(bars, c.shape, actions, previewId)),
  );
  const shape = byId.get(chosen.signature) as Shape;
  const row: RowSegment[] = shape.map((s, i) => ({
    x: s.x,
    length: s.length,
    styleId: styleOf(previewId, i),
  }));
  // CR-004 §7.1 item 1: decoration continues the gameplay PRNG after selection
  const [decorated, next] = decorate(row, request, afterDraws);
  return { bars: decorated, prngState: next };
};

/** ADR-0016: the colour of a generated row's bar. */
function styleOf(previewId: number, index: number): number {
  return (previewId + index) % GENERATOR.styles;
}
