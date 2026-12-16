import { createEngine, type Engine } from '@prismline/game-engine';
import { PlayerProfile } from './profile';
import {
  BALANCE_VERSION,
  RULES_VERSION,
  type GameState,
  type MoveResult,
} from '@prismline/game-contracts';

export const SAVE_KEY = 'prismline.save.v1';
export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export type SessionResult =
  | MoveResult
  | {
      readonly status: 'busy';
      readonly events: readonly [];
      readonly state: GameState;
      readonly rejection: null;
    };

/** Owns engine transactions. Playback changes presentation only, never the saved outcome. */
export class GameSession {
  readonly profile: PlayerProfile;
  private current!: GameState;
  private busy = false;
  notice = '';

  constructor(
    private readonly storage: SaveStore,
    seed: number,
    private readonly engine: Engine = createEngine(),
  ) {
    this.profile = new PlayerProfile(storage);
    let raw: string | null = null;
    try {
      raw = storage.getItem(SAVE_KEY);
    } catch {
      this.notice = 'Saving is unavailable. You can still play.';
    }
    if (raw !== null) {
      let snapshot: unknown;
      try {
        snapshot = JSON.parse(raw);
      } catch {
        snapshot = null;
      }
      const restored = this.engine.restoreRun(snapshot);
      if (restored.status === 'ok') {
        this.current = restored.state;
        this.notice = 'Run resumed.';
        return;
      }
      try {
        storage.removeItem(SAVE_KEY);
      } catch {
        /* A fresh run remains playable. */
      }
      this.notice = 'This save could not be resumed. A new run has started.';
    }
    this.newRun(seed);
  }

  get state(): GameState {
    return this.current;
  }
  get isBusy(): boolean {
    return this.busy;
  }
  snapshot(): GameState {
    return this.engine.getStateSnapshot(this.current);
  }
  legalMoves() {
    return this.engine.enumerateLegalMoves(this.current);
  }
  legalTargets(blockId: number): readonly number[] {
    return this.engine.enumerateLegalMoves(this.current, blockId).map((move) => move.targetX);
  }

  newRun(seed: number): MoveResult {
    const words = crypto.getRandomValues(new Uint32Array(2));
    const result = this.engine.newRun({
      type: 'NewRun',
      runId: `run-${Array.from(words, (word) => word.toString(36)).join('')}`,
      seed,
      rulesVersion: RULES_VERSION,
      balanceVersion: BALANCE_VERSION,
      unlockBaseRows: this.profile.unlockBaseRows,
    });
    if (result.status !== 'accepted') throw new Error(result.rejection.message);
    this.current = result.state;
    this.busy = false;
    this.persist();
    return result;
  }

  submit(blockId: number, targetX: number): SessionResult {
    if (this.busy) return this.busyResult();
    return this.accept(
      this.engine.submitMove(this.current, {
        type: 'SubmitMove',
        runId: this.current.runId,
        expectedTurn: this.current.turnNumber,
        blockId,
        targetX,
      }),
    );
  }

  advance(): SessionResult {
    if (this.busy) return this.busyResult();
    return this.accept(
      this.engine.advanceRow(this.current, {
        type: 'AdvanceRow',
        runId: this.current.runId,
        expectedTurn: this.current.turnNumber,
      }),
    );
  }

  /** The rewarded second chance (CR-005); the bridge calls it only for an earned result. */
  revive(): SessionResult {
    if (this.busy) return this.busyResult();
    return this.accept(
      this.engine.revive(this.current, {
        type: 'Revive',
        runId: this.current.runId,
        expectedTurn: this.current.turnNumber,
      }),
    );
  }

  finishPlayback(): void {
    this.busy = false;
  }

  private busyResult(): SessionResult {
    return { status: 'busy', state: this.current, events: [], rejection: null };
  }

  private accept(result: MoveResult): MoveResult {
    if (result.status === 'accepted') {
      this.profile.count(this.current, result.state);
      this.current = result.state;
      this.busy = true;
      this.persist();
    }
    return result;
  }

  private persist(): void {
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.engine.getStateSnapshot(this.current)));
    } catch {
      this.notice = 'Saving is unavailable. You can still play.';
    }
  }
}
