/**
 * @prismline/game-engine — pure TypeScript, deterministic, independent of Phaser and the browser.
 *
 * Gate 1 (ADR-0010): legal-move enumeration and move validation. Gravity, clears, insertion
 * and the committed turn arrive at Gate 2.
 */
import { CONTRACTS_VERSION } from '@prismline/game-contracts';

export const ENGINE_NAME = '@prismline/game-engine';

export interface EngineInfo {
  readonly name: string;
  readonly contractsVersion: string;
}

export function getEngineInfo(): EngineInfo {
  return { name: ENGINE_NAME, contractsVersion: CONTRACTS_VERSION };
}

export { enumerateLegalMoves, gate1Api, validateAdvanceRow, validateSubmitMove } from './movement';
export { advanceRow, createEngine, EngineStateError, submitMove, type Gate2Engine } from './turn';
export {
  fixturePreviewSource,
  PreviewSourceError,
  type PreviewRequest,
  type PreviewResponse,
  type PreviewSource,
} from './preview';
export { GravityLimitError } from './physics';
