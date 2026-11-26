import type {
  BonusSource,
  ClearedSpecial,
  EventPayloads,
  GameEvent,
  GameEventType,
} from '@prismline/game-contracts';
import { EngineStateError } from './errors';

/** CR-003 (replaces 02 R07's wave formula): a turn earns 8 × rows cleared × clear waves. */
export function turnPoints(rows: number, waves: number): number {
  return 8 * rows * waves;
}

/**
 * Points reported for one wave (CR-003): the growth of the turn total, so the waves of a
 * turn always sum to turnPoints(rows, waves).
 */
export function waveDelta(rowsBefore: number, rowsInWave: number, waveIndex: number): number {
  return turnPoints(rowsBefore + rowsInWave, waveIndex) - turnPoints(rowsBefore, waveIndex - 1);
}

/**
 * Collects one turn's ordered events (02 R09 step 10, CONTRACT_V0 §5): event id is
 * (turn, sequence); gravity ticks and waves are numbered 1, 2, … across the whole turn.
 * Each wave carries `pointsAwarded` (CR-003 waveDelta) and is followed by its `ScoreChanged`;
 * `score` starts at the run's score before the turn. With `recording` false (the
 * generator's simulations) the counters still run but no events are kept.
 * `guardianCharges` is the banked charge at the start of the turn; `guardianCharged` turns
 * true when a Guardian is charged during it (CR-004 §5.10; works with recording off).
 */
export class Transcript {
  readonly events: GameEvent[] = [];
  tick = 0;
  wave = 0;
  rowsCleared = 0;

  guardianCharged = false;
  /** `pointsAwarded` of the latest wave: P_k for a Surge in that wave's Effect Phase. */
  lastWavePoints = 0;

  constructor(
    readonly turn: number,
    public score = 0,
    readonly recording = true,
    readonly guardianCharges: 0 | 1 = 0,
  ) {}

  emit<K extends GameEventType>(type: K, payload: EventPayloads[K]): void {
    if (this.recording)
      this.events.push({
        type,
        turn: this.turn,
        sequence: this.events.length,
        payload,
      } as GameEvent);
  }

  /** Records one clear wave (02 R05) and its points (CR-003). */
  clearWave(
    rowIndices: readonly number[],
    removedBarIds: readonly number[],
    specials: readonly ClearedSpecial[] = [],
  ): void {
    this.wave++;
    const points = waveDelta(this.rowsCleared, rowIndices.length, this.wave);
    this.lastWavePoints = points;
    this.rowsCleared += rowIndices.length;
    this.emit('RowsCleared', {
      waveIndex: this.wave,
      rowIndices,
      removedBarIds,
      pointsAwarded: points,
      specials,
    });
    this.emit('ScoreChanged', { from: this.score, to: this.score + points, delta: points });
    this.score += points;
  }

  /**
   * A special's bonus (CR-004 §3.1–3.2): BonusAwarded, then its ScoreChanged. Bonuses are
   * positive multiples of 8, which keeps F-03 true; anything else is an engine bug.
   */
  bonus(
    source: BonusSource,
    blockId: number | null,
    waveIndex: number,
    basis: number,
    points: number,
  ): void {
    if (!(points > 0 && points % 8 === 0)) {
      throw new EngineStateError(`bonus points must be a positive multiple of 8, got ${points}`);
    }
    this.emit('BonusAwarded', { source, blockId, waveIndex, basis, points });
    this.emit('ScoreChanged', { from: this.score, to: this.score + points, delta: points });
    this.score += points;
  }
}
