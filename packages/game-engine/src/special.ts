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
  bountyBonus,
  MAX_CHAIN_DEPTH,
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

/** A removal kind's targeting on the depth's snapshot `board` (CR-004 §5). */
export type Targeting = (
  special: Bar,
  board: readonly Bar[],
) => { readonly area: EffectArea; readonly targets: readonly BarId[] };
export type RemovalTable = Partial<Record<SpecialKind, Targeting>>;

/** The removal kinds implemented so far (WU4 adds Beam, Nova, Comet, Drill and Prism). */
export const REMOVALS: RemovalTable = {};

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
      const { area, targets } = targeting(a.bar, snapshot);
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
