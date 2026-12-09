import type { GameState } from '@prismline/game-contracts';
import type { SaveStore } from './session';

export const PROFILE_KEY = 'prismline.profile.v1';
export interface ProfileRecord {
  lifetimeRows: number;
  lastCounted: { runId: string; turnNumber: number };
}
/** Profile progression is separate from deterministic run state (ADR-0020). */
export class PlayerProfile {
  private record: ProfileRecord = { lifetimeRows: 0, lastCounted: { runId: '', turnNumber: 0 } };
  constructor(private readonly storage: Pick<SaveStore, 'getItem' | 'setItem'>) {
    try {
      const data: unknown = JSON.parse(storage.getItem(PROFILE_KEY) ?? 'null');
      if (typeof data !== 'object' || data === null) return;
      const p = data as Partial<ProfileRecord>;
      if (
        Number.isSafeInteger(p.lifetimeRows) &&
        Number(p.lifetimeRows) >= 0 &&
        typeof p.lastCounted?.runId === 'string' &&
        Number.isSafeInteger(p.lastCounted.turnNumber) &&
        p.lastCounted.turnNumber >= 0
      )
        this.record = { lifetimeRows: Number(p.lifetimeRows), lastCounted: { ...p.lastCounted } };
    } catch {
      /* A missing profile must not prevent play. */
    }
  }
  get value(): Readonly<ProfileRecord> {
    return structuredClone(this.record);
  }
  get level(): number {
    return 1 + Math.floor(this.record.lifetimeRows / 10);
  }
  get unlockBaseRows(): number {
    return Math.min(this.record.lifetimeRows, 27);
  }
  count(
    previous: Pick<GameState, 'rowsClearedTotal'>,
    next: Pick<GameState, 'runId' | 'turnNumber' | 'rowsClearedTotal'>,
  ): void {
    const last = this.record.lastCounted;
    if (next.runId === last.runId && next.turnNumber <= last.turnNumber) return;
    this.record = {
      lifetimeRows: this.record.lifetimeRows + next.rowsClearedTotal - previous.rowsClearedTotal,
      lastCounted: { runId: next.runId, turnNumber: next.turnNumber },
    };
    try {
      this.storage.setItem(PROFILE_KEY, JSON.stringify(this.record));
    } catch {
      /* The in-memory profile still advances. */
    }
  }
}
