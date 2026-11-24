import type { EventPayloads, GameEvent, GameEventType } from '@prismline/game-contracts';

/**
 * Collects one accepted turn's ordered events (02 R09 step 10, CONTRACT_V0 §5): event id
 * is (turn, sequence); gravity ticks and waves are numbered 1, 2, … across the whole turn.
 */
export class Transcript {
  readonly events: GameEvent[] = [];
  tick = 0;
  wave = 0;

  constructor(readonly turn: number) {}

  emit<K extends GameEventType>(type: K, payload: EventPayloads[K]): void {
    this.events.push({ type, turn: this.turn, sequence: this.events.length, payload } as GameEvent);
  }
}
