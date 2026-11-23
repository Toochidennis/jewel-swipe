/**
 * @prismline/game-engine — pure TypeScript, deterministic, independent of Phaser and the browser.
 *
 * Foundation only: no game rules yet. They are implemented from the Prismline master specification.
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
