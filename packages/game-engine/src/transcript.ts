import type { EventPayloads, GameEvent, GameEventType } from '@prismline/game-contracts';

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
 */
export class Transcript {
  readonly events: GameEvent[] = [];
  tick = 0;
  wave = 0;
  rowsCleared = 0;

  constructor(
    readonly turn: number,
    public score = 0,
    readonly recording = true,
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
  clearWave(rowIndices: readonly number[], removedBarIds: readonly number[]): void {
    this.wave++;
    const points = waveDelta(this.rowsCleared, rowIndices.length, this.wave);
    this.rowsCleared += rowIndices.length;
    this.emit('RowsCleared', {
      waveIndex: this.wave,
      rowIndices,
      removedBarIds,
      pointsAwarded: points,
    });
    this.emit('ScoreChanged', { from: this.score, to: this.score + points, delta: points });
    this.score += points;
  }
}
