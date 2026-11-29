/** Special-block unlocks (ADR-0020): every 3 effective unlock rows, kept across runs. */
import {
  SPECIAL_KINDS,
  UNLOCK_ROWS,
  UNLOCK_ROWS_CAP,
  type GameState,
  type SpecialKind,
} from '@prismline/game-contracts';

/** Effective unlock rows of a run: min(27, unlockBaseRows + rowsClearedTotal). */
export function unlockRows(state: Pick<GameState, 'unlockBaseRows' | 'rowsClearedTotal'>): number {
  return Math.min(UNLOCK_ROWS_CAP, state.unlockBaseRows + state.rowsClearedTotal);
}

/** The kinds unlocked at `rows` effective unlock rows, in canonical order. */
export function unlockedKinds(rows: number): readonly SpecialKind[] {
  return SPECIAL_KINDS.filter((kind) => UNLOCK_ROWS[kind] <= rows);
}
