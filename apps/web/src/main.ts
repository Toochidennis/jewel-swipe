import '@fontsource-variable/manrope';
import './style.css';
import * as Phaser from 'phaser';
import { GameSession, type SaveStore } from './game/session';
import { PlayScene } from './game/scene';
import { GameShell } from './game/shell';
import { registerServiceWorker } from './pwa';
import { AdsBridge, browserAdsEnv, type HostWindow } from './ads/bridge';
import type { GameEvent, GameState, LegalMove, RowDefinition } from '@prismline/game-contracts';

function seed(): number {
  const value = new URLSearchParams(location.search).get('seed');
  if (value !== null && /^\d+$/.test(value)) {
    const number = Number(value);
    if (Number.isInteger(number) && number >= 0 && number <= 0xffffffff) return number;
  }
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
const storage: SaveStore = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};
const replay = import.meta.env.DEV
  ? (await import('./game/replay-lab')).prepareReplay(
      new URLSearchParams(location.search).get('replay'),
      storage,
    )
  : undefined;
const session = new GameSession(storage, seed(), replay?.engine);
const ads = new AdsBridge(browserAdsEnv(storage, window as unknown as HostWindow));
const shell = new GameShell(session, seed, ads);
const scene = new PlayScene(session, shell);
shell.attach(scene);
ads.start();
new Phaser.Game({
  type: Phaser.AUTO,
  parent: shell.surface,
  width: 640,
  height: 832,
  transparent: true,
  banner: false,
  autoFocus: false,
  antialias: true,
  // Jewel textures are baked 1:1 with the screen; whole-pixel placement keeps them sharp.
  roundPixels: true,
  audio: { noAudio: true },
  input: { mouse: false, touch: false, keyboard: false },
  scene: [scene],
});
interface CssRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
declare global {
  interface Window {
    __prismline?: {
      getState(): GameState;
      getLegalMoves(): readonly LegalMove[];
      isBusy(): boolean;
      getEvents(): readonly GameEvent[];
      getDisplayedPreview(): RowDefinition | null;
      getPreviewGraphics(): {
        x: number;
        y: number;
        texture: string;
        width: number;
        height: number;
      }[];
      captureAtStage(stage: string | null): void;
      captureHeld(): boolean;
      lastPlaybackMs(): number;
      lastPlaybackStages(): { event: string; startMs: number; durationMs: number }[];
      audioStatus(): {
        unlocked: boolean;
        cuesPlayed: number;
        musicPlaying: boolean;
        musicReady: boolean;
        musicPreparationMs: number;
      };
      fps(): number;
      playbackStage(): string;
      getPresentation(): { id: number; x: number; y: number }[];
      getSelection(): { blockId: number; x: number } | null;
      isPaused(): boolean;
      getTopRowMarkers(): readonly number[];
      boardRect(): CssRect;
      previewRect(): CssRect;
    };
  }
}
if (import.meta.env.PROD) registerServiceWorker(navigator, window, import.meta.env.BASE_URL);
if (import.meta.env.DEV) {
  const link = document.createElement('a');
  link.href = '/showcase.html';
  link.textContent = 'Specials concept preview';
  link.className = 'showcase-link';
  document.querySelector('#settings-dialog')?.append(link);
  const rect = (top: number, height: number): CssRect => {
    const bounds = shell.surface.getBoundingClientRect();
    return {
      x: bounds.x,
      y: bounds.y + (bounds.width * top) / 640,
      width: bounds.width,
      height: (bounds.width * height) / 640,
    };
  };
  window.__prismline = Object.freeze({
    captureAtStage: (stage) => scene.captureAtStage(stage),
    captureHeld: () => scene.captureHeld,
    lastPlaybackMs: () => scene.lastPlaybackMs,
    lastPlaybackStages: () => scene.lastPlaybackStages(),
    audioStatus: () => ({
      unlocked: shell.sound.scheduler.unlocked,
      cuesPlayed: shell.sound.cuesPlayed,
      musicPlaying: shell.sound.musicPlaying,
      musicReady: shell.sound.musicReady,
      musicPreparationMs: shell.sound.musicPreparationMs,
    }),
    fps: () => scene.fps(),
    playbackStage: () => scene.playbackStage(),
    getState: () => session.snapshot(),
    getLegalMoves: () => session.legalMoves().map((move) => ({ ...move })),
    isBusy: () => session.isBusy,
    getEvents: () => scene.lastEvents,
    getDisplayedPreview: () => scene.displayedPreview,
    getPreviewGraphics: () => scene.previewGraphics(),
    getPresentation: () => scene.presentation(),
    getSelection: () =>
      scene.chosen.bar ? { blockId: scene.chosen.bar.id, x: scene.chosen.x } : null,
    isPaused: () => scene.paused,
    getTopRowMarkers: () => [...scene.topRowMarkers],
    boardRect: () => rect(0, 800),
    previewRect: () => rect(804, 28),
  });
}
