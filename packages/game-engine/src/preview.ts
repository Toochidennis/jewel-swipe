/**
 * Where the next incoming-row preview comes from (02 R06, R09 step 9; ADR-0013).
 *
 * The engine asks a PreviewSource for the next preview only AFTER the turn is fully
 * resolved and the run survived, so a source can never influence the current turn's
 * physics. The engine validates the returned row against the incoming-row grammar.
 *
 * Gate 2 uses `fixturePreviewSource` (a fixed, explicit sequence). Gate 3's seeded
 * generator implements the same interface: it receives the resolved board and the PRNG
 * state, and returns the row and the advanced PRNG state.
 */
import type { Bar, PreviewId, PrngState, RowSegment } from '@prismline/game-contracts';

export interface PreviewRequest {
  /** The id the new preview will have (`state.nextPreviewId`). */
  readonly previewId: PreviewId;
  /** The turn being resolved. */
  readonly turnNumber: number;
  /** The fully resolved board the preview is being chosen for. */
  readonly bars: readonly Bar[];
  readonly prngState: PrngState;
  /** Per-run level after this turn (drives the special row rate, CR-004 §7). */
  readonly level: number;
  /** Effective unlock rows: min(27, unlockBaseRows + rowsClearedTotal) (ADR-0020). */
  readonly unlockRows: number;
  /** The banked Guardian charge after this turn (CR-004 §5.10). */
  readonly guardianCharges: 0 | 1;
}

export interface PreviewResponse {
  readonly bars: readonly RowSegment[];
  /** The gameplay PRNG state after choosing the row (unchanged for a fixture source). */
  readonly prngState: PrngState;
}

export type PreviewSource = (request: PreviewRequest) => PreviewResponse;

/** The preview source failed or returned unusable data. The turn is not committed. */
export class PreviewSourceError extends Error {
  override readonly name = 'PreviewSourceError';
}

/**
 * FIXTURE ONLY (tests, golden replays and graybox use; never production generation).
 * `rows[i]` is the preview with id `firstPreviewId + i`. Keyed by preview id, not by call
 * count, so replays are independent of call history. A missing entry throws: the fixture
 * is exhausted, and no row is invented.
 */
export function fixturePreviewSource(
  rows: readonly (readonly RowSegment[])[],
  firstPreviewId: PreviewId,
): PreviewSource {
  return ({ previewId, prngState }) => {
    const bars = rows[previewId - firstPreviewId];
    if (bars === undefined) {
      throw new PreviewSourceError(
        `no fixture preview for preview id ${previewId} (the fixture supplies ids ${firstPreviewId}..${firstPreviewId + rows.length - 1})`,
      );
    }
    return { bars, prngState };
  };
}
