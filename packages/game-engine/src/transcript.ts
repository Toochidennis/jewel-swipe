import type { EventPayloads, GameEvent, GameEventType } from '@prismline/game-contracts';

/** 02 R07 / 03 A: points for one wave. */
export function wavePoints(rowsInWave: number, waveIndex: number): number {
  return 100 * rowsInWave * Math.min(waveIndex, 5) + 50 * Math.max(0, rowsInWave - 1);
}

/**
 * Collects one turn's ordered events (02 R09 step 10, CONTRACT_V0 §5): event id is
 * (turn, sequence); gravity ticks and waves are numbered 1, 2, … across the whole turn.
 * Each wave carries `pointsAwarded` and is followed by its `ScoreChanged` (02 R07);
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

  /** Records one clear wave (02 R05) and its points (02 R07). */
  clearWave(rowIndices: readonly number[], removedBarIds: readonly number[]): void {
    this.wave++;
    this.rowsCleared += rowIndices.length;
    const points = wavePoints(rowIndices.length, this.wave);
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
