/**
 * The Effect Phase of one clear wave (CR-004 §3.3, §4). Pure: inputs are never mutated.
 *
 * Specials on the wave's cleared bars activate at depth 1, in id order and by class:
 * bookkeeping (score only), then removals (targets computed on the depth's snapshot,
 * unioned and credited to the lowest-id source), then magnets. Specials on bars removed at
 * depth 1 activate at depth 2; specials removed at depth 2 fizzle with DEPTH_LIMIT.
 * Resonance pays once per wave for two or more effective activations (Guardian excluded).
 *
 * WU2 builds the loop and the score-only kinds (Spark, Surge, Bounty). Removal kinds are
 * supplied through `RemovalTable` (filled in WU4); Magnet and Guardian arrive in WU5/WU6.
 */
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  bountyBonus,
  MAX_CHAIN_DEPTH,
  PRISM_CAP,
  PRISM_CAP_COMBO,
  MAX_SURGES_PER_WAVE,
  resonanceBonus,
  sparkBonus,
  specialClass,
  type Bar,
  type BarId,
  type EffectArea,
  type EffectRemoval,
  type SpecialKind,
} from '@prismline/game-contracts';
import { EngineStateError } from './errors';
import type { Transcript } from './transcript';

/** Per-depth context of a removal: Prism's cap is 6 beside a Beam/Nova/Comet/Drill (§4.3). */
export interface TargetingContext {
  readonly prismCap: number;
}

/**
 * A removal kind's targeting on the depth's snapshot `board`, from the special's former
 * footprint (x0 = bar.x, x1 = bar.x + length − 1, y = bar.y). Targets are ascending ids.
 */
export type Targeting = (
  special: Bar,
  board: readonly Bar[],
  context: TargetingContext,
) => { readonly area: EffectArea; readonly targets: readonly BarId[] };
export type RemovalTable = Partial<Record<SpecialKind, Targeting>>;

const BEAM_RANGE = 4;
const LAST_X = BOARD_WIDTH - 1;
const LAST_Y = BOARD_HEIGHT - 1;
const lastX = (b: Bar) => b.x + b.length - 1;
const covers = (b: Bar, column: number) => b.x <= column && column <= lastX(b);
const ascending = (ids: Iterable<BarId>) => [...new Set(ids)].sort((a, b) => a - b);

/** The five removal kinds (CR-004 §5.2, 5.4, 5.5, 5.6, 5.8). */
export const REMOVALS: RemovalTable = {
  beam: (s, board) => {
    const mid = s.x + Math.floor((s.length - 1) / 2);
    const columns = s.length % 2 === 1 ? [mid] : [mid, mid + 1];
    const rows: number[] = [];
    for (let r = Math.max(0, s.y - BEAM_RANGE); r < s.y; r++) rows.push(r);
    const targets = board.filter((b) => rows.includes(b.y) && columns.some((c) => covers(b, c)));
    return { area: { shape: 'beam', columns, rows }, targets: ascending(targets.map((b) => b.id)) };
  },
  nova: (s, board) => {
    const xFrom = Math.max(0, s.x - 1);
    const xTo = Math.min(LAST_X, lastX(s) + 1);
    const yFrom = Math.max(0, s.y - 1);
    const yTo = Math.min(LAST_Y, s.y + 1);
    const targets = board.filter(
      (b) => b.y >= yFrom && b.y <= yTo && b.x <= xTo && lastX(b) >= xFrom,
    );
    return {
      area: { shape: 'box', xFrom, xTo, yFrom, yTo },
      targets: ascending(targets.map((b) => b.id)),
    };
  },
  comet: (_, board) => {
    if (board.length === 0) return { area: { shape: 'row', row: null }, targets: [] };
    const row = Math.min(...board.map((b) => b.y));
    const targets = board.filter((b) => b.y === row);
    return { area: { shape: 'row', row }, targets: ascending(targets.map((b) => b.id)) };
  },
  drill: (s, board) => {
    const columns: number[] = [];
    const hits: { column: number; blockId: BarId | null; row: number | null }[] = [];
    for (let column = s.x; column <= lastX(s); column++) {
      columns.push(column);
      let hit: Bar | undefined;
      for (const b of board) {
        if (b.y > s.y && covers(b, column) && (hit === undefined || b.y < hit.y)) hit = b;
      }
      hits.push({ column, blockId: hit?.id ?? null, row: hit?.y ?? null });
    }
    const targets = hits.flatMap((h) => (h.blockId === null ? [] : [h.blockId]));
    return { area: { shape: 'drill', columns, hits }, targets: ascending(targets) };
  },
  prism: (_, board, { prismCap: cap }) => {
    if (board.length === 0) return { area: { shape: 'style', styleId: null, cap }, targets: [] };
    const counts = new Map<number, number>();
    for (const b of board) counts.set(b.styleId, (counts.get(b.styleId) ?? 0) + 1);
    let styleId = -1;
    let best = 0;
    for (const [style, n] of counts) {
      if (n > best || (n === best && style < styleId)) [styleId, best] = [style, n];
    }
    const chosen = board
      .filter((b) => b.styleId === styleId)
      .sort((a, b) => a.y - b.y || a.id - b.id)
      .slice(0, cap);
    return { area: { shape: 'style', styleId, cap }, targets: ascending(chosen.map((b) => b.id)) };
  },
};

/** Kinds that raise a Prism's cap at the same depth (§4.3). */
const CO_REMOVAL: ReadonlySet<SpecialKind> = new Set(['beam', 'nova', 'comet', 'drill']);

export interface EffectOptions {
  readonly removals?: RemovalTable;
  /** Called with the board after each depth (tests assert §3.6: no full row). */
  readonly onDepth?: (board: readonly Bar[]) => void;
}

interface Activation {
  readonly bar: Bar;
  readonly kind: SpecialKind;
  readonly byBlockId: BarId | null;
}

/** Resolves wave `t.wave`'s Effect Phase on `board` (= S_1) and returns the board after it. */
export function effectPhase(
  board: readonly Bar[],
  cleared: readonly Bar[],
  t: Transcript,
  options: EffectOptions = {},
): readonly Bar[] {
  const removals = options.removals ?? REMOVALS;
  const k = t.wave;
  const pk = t.lastWavePoints;
  let current = board;
  let pending = activations(cleared, () => null);
  let effective = 0;
  let surges = 0;

  for (let d = 1; d <= MAX_CHAIN_DEPTH && pending.length > 0; d++) {
    const depth = d as 1 | 2;
    const snapshot = current;
    const prismCap = pending.some((x) => CO_REMOVAL.has(x.kind)) ? PRISM_CAP_COMBO : PRISM_CAP;
    const activate = (a: Activation) =>
      t.emit('SpecialActivated', {
        blockId: a.bar.id,
        kind: a.kind,
        depth,
        waveIndex: k,
        byBlockId: a.byBlockId,
      });
    const fizzle = (a: Activation, reason: 'NO_TARGET' | 'CAP_REACHED') =>
      t.emit('SpecialFizzled', { blockId: a.bar.id, kind: a.kind, reason, depth, waveIndex: k });

    // (a) bookkeeping kinds, id order
    for (const a of pending.filter((x) => specialClass(x.kind) === 'book')) {
      if (a.kind === 'guardian') throw notBuilt(a.kind);
      activate(a);
      if (a.kind === 'surge' && surges >= MAX_SURGES_PER_WAVE) {
        fizzle(a, 'CAP_REACHED');
        continue;
      }
      if (a.kind === 'spark') t.bonus('spark', a.bar.id, k, k, sparkBonus(k));
      else if (a.kind === 'surge') {
        surges++;
        t.bonus('surge', a.bar.id, k, pk, pk);
      } else {
        const age = a.bar.bountyAge ?? 0;
        t.bonus('bounty', a.bar.id, k, age, bountyBonus(age));
      }
      effective++;
    }

    // (b) removal kinds, id order, all targeting the same snapshot
    const credit = new Map<BarId, BarId>();
    for (const a of pending.filter((x) => specialClass(x.kind) === 'removal')) {
      const targeting = removals[a.kind];
      if (targeting === undefined) throw notBuilt(a.kind);
      activate(a);
      const { area, targets } = targeting(a.bar, snapshot, { prismCap });
      t.emit('SpecialTargeted', {
        blockId: a.bar.id,
        kind: a.kind,
        depth,
        waveIndex: k,
        area,
        targetBarIds: targets,
      });
      if (targets.length === 0) {
        fizzle(a, 'NO_TARGET');
        continue;
      }
      effective++;
      for (const id of targets) if (!credit.has(id)) credit.set(id, a.bar.id);
    }

    // (c) the union, credited to the lowest source (sources run in id order)
    const removed = current.filter((b) => credit.has(b.id));
    if (removed.length > 0) {
      const entries: EffectRemoval[] = removed.map((b) => ({
        blockId: b.id,
        byBlockId: credit.get(b.id) as BarId,
        ...(b.special === undefined ? {} : { special: b.special }),
      }));
      t.emit('BarsRemovedByEffect', { depth, waveIndex: k, removals: entries });
      current = current.filter((b) => !credit.has(b.id));
    }

    // (d) magnets (WU5)
    for (const a of pending.filter((x) => specialClass(x.kind) === 'magnet'))
      throw notBuilt(a.kind);

    options.onDepth?.(current);
    pending = activations(removed, (b) => credit.get(b.id) as BarId);
  }

  // Specials removed at the last depth never activate (§4.6)
  for (const a of pending) {
    t.emit('SpecialFizzled', {
      blockId: a.bar.id,
      kind: a.kind,
      reason: 'DEPTH_LIMIT',
      depth: MAX_CHAIN_DEPTH,
      waveIndex: k,
    });
  }
  if (effective >= 2) t.bonus('resonance', null, k, effective, resonanceBonus(effective));
  return current;
}

/** The specials among `bars`, in id order. */
function activations(bars: readonly Bar[], by: (b: Bar) => BarId | null): Activation[] {
  return bars
    .flatMap((b) =>
      b.special === undefined ? [] : [{ bar: b, kind: b.special, byBlockId: by(b) }],
    )
    .sort((x, y) => x.bar.id - y.bar.id);
}

function notBuilt(kind: SpecialKind): EngineStateError {
  return new EngineStateError(`special kind ${kind} is not implemented yet (CR-004 WU4–WU6)`);
}
