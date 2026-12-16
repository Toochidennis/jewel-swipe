/**
 * @prismline/game-engine — pure TypeScript, deterministic, independent of Phaser and the browser.
 *
 * Gate 1: legal moves and validation. Gate 2: the committed turn. Gate 3: scoring and
 * progression, the sfc32 PRNG, the seeded generator, the run lifecycle and save/restore.
 * `createEngine()` returns the complete GameEngineApi (contract 1.0.0).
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

export {
  enumerateLegalMoves,
  gate1Api,
  validateAdvanceRow,
  validateRevive,
  validateSubmitMove,
} from './movement';
export { revive } from './revive';
export { advanceRow, EngineStateError, submitMove } from './turn';
export {
  createEngine,
  getStateSnapshot,
  newRun,
  restoreRun,
  START_BOARD,
  type Engine,
} from './engine';
export {
  fixturePreviewSource,
  PreviewSourceError,
  type PreviewRequest,
  type PreviewResponse,
  type PreviewSource,
} from './preview';
export { GravityLimitError } from './physics';
export { unlockedKinds, unlockRows } from './unlocks';
/** What a Bounty of `age` pays when cleared (CR-004 §5.7); the UI's Bounty label (§10). */
export { bountyBonus as bountyValue } from '@prismline/game-contracts';
export {
  drawCandidates,
  drawRow,
  evaluateCandidate,
  GENERATOR,
  sampleMoves,
  seededPreviewSource,
  selectCandidate,
  signatureOf,
  type Candidate,
  type Evaluation,
  type Shape,
} from './generator';
