import type * as Phaser from 'phaser';
import type { SpecialKind } from '@prismline/game-contracts';
import { SPECIAL_ART } from '../art/specials';

const KINDS = Object.keys(SPECIAL_ART) as SpecialKind[];
/** Seconds between idle sparkles; specials take turns so the board never strobes. */
export const SHIMMER_EVERY_MS = 2600;

/** The special a baked jewel texture carries (`crystal-<style>-<len>-<kind>-…`), if any. */
export function specialOf(key: string): SpecialKind | null {
  const kind = key.split('-')[3];
  return KINDS.find((k) => k === kind) ?? null;
}

/** Centre of the set stone inside a bar sprite (Bounty sits left of its value). */
export function gemPoint(sprite: Phaser.GameObjects.Image): { x: number; y: number } {
  const offset = specialOf(sprite.texture.key) === 'bounty' ? 20 : 0;
  return {
    x: sprite.x + sprite.displayWidth / 2 - offset,
    y: sprite.y + sprite.displayHeight / 2,
  };
}

/** A four-point glint crosses the stone: it flares, turns and fades. */
export function shimmer(
  scene: Phaser.Scene,
  board: Phaser.GameObjects.Container,
  sprite: Phaser.GameObjects.Image,
  delay: number,
): void {
  const at = gemPoint(sprite);
  const glint = scene.add
    .image(at.x - 9, at.y - 10, 'glint')
    .setBlendMode('SCREEN')
    .setScale(0)
    .setAlpha(0.95);
  board.add(glint);
  scene.tweens.add({
    targets: glint,
    scale: { from: 0, to: 0.42 },
    angle: { from: -20, to: 25 },
    alpha: { from: 0.95, to: 0 },
    delay,
    duration: 520,
    ease: 'Sine.easeOut',
    onComplete: () => glint.destroy(),
  });
}

/** The stone ignites before its effect: a white-hot core and a ring in its colour. */
export function ignite(
  scene: Phaser.Scene,
  board: Phaser.GameObjects.Container,
  sprite: Phaser.GameObjects.Image,
  kind: SpecialKind,
  duration: number,
): void {
  const at = gemPoint(sprite);
  const color = SPECIAL_ART[kind].color;
  const core = scene.add.image(at.x, at.y, 'dot').setBlendMode('SCREEN').setScale(0.4);
  const halo = scene.add
    .image(at.x, at.y, 'dot')
    .setBlendMode('SCREEN')
    .setTint(color)
    .setScale(0.6);
  const ring = scene.add
    .image(at.x, at.y, 'ring')
    .setBlendMode('SCREEN')
    .setTint(color)
    .setScale(0.3);
  const star = scene.add.image(at.x, at.y, 'glint').setBlendMode('SCREEN').setScale(0.2);
  board.add([halo, core, ring, star]);
  const parts = [
    { targets: core, scale: 1.3, alpha: 0 },
    { targets: halo, scale: 2.6, alpha: 0 },
    { targets: ring, scale: 1.9, alpha: 0 },
    { targets: star, scale: 1.1, angle: 45, alpha: 0 },
  ];
  for (const part of parts)
    scene.tweens.add({
      ...part,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => part.targets.destroy(),
    });
}
