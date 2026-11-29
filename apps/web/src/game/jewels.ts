import type * as Phaser from 'phaser';
import type { Bar, RowDefinition } from '@prismline/game-contracts';
import { CELL } from '../art/textures';
import { specialTexture } from '../art/specials';
export { CELL } from '../art/textures';
export function jewel(
  scene: Phaser.Scene,
  bar: Pick<Bar, 'length' | 'styleId' | 'special' | 'bountyAge'>,
  preview = false,
): Phaser.GameObjects.Image {
  return scene.add
    .image(0, 0, specialTexture(scene, bar, preview))
    .setOrigin(0)
    .setDisplaySize(bar.length * CELL, CELL);
}
export function drawPreview(
  scene: Phaser.Scene,
  row: RowDefinition | null,
): Phaser.GameObjects.Container {
  const group = scene.add.container(0, 804);
  const cells = scene.add.graphics();
  cells.fillStyle(0x170a30, 0.85).fillRoundedRect(0, 0, 640, 28, 8);
  group.add(cells);
  for (const bar of row?.bars ?? [])
    group.add(
      jewel(scene, bar, true)
        .setPosition(bar.x * CELL, 0)
        .setDisplaySize(bar.length * CELL, 28),
    );
  return group;
}
