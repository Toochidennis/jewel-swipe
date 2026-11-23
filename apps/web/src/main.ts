/**
 * Prismline web entry — foundation placeholder only.
 *
 * Boots an empty Phaser game to prove the Phaser + Vite + workspace wiring.
 * Screens, scenes, input and animation are Codex-owned UI work for the UI phase.
 * The web app renders engine events; it never computes gameplay outcomes.
 */
import * as Phaser from 'phaser';
import { getEngineInfo } from '@prismline/game-engine';

const engine = getEngineInfo();

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: 800,
  height: 600,
  backgroundColor: '#000000',
  scene: [],
});

console.info(`Prismline foundation: ${engine.name}, contracts ${engine.contractsVersion}`);
