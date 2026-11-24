import type * as Phaser from 'phaser';
import type { Bar, RowDefinition } from '@prismline/game-contracts';
import { CELL, jewelKey } from '../art/textures';
export { CELL } from '../art/textures';
export function jewel(
  scene: Phaser.Scene,
  bar: Pick<Bar, 'length' | 'styleId'>,
): Phaser.GameObjects.Image {
  return scene.add
    .image(0, 0, jewelKey(bar.styleId, bar.length))
    .setOrigin(0)
    .setDisplaySize(bar.length * CELL, CELL);
}
export function drawPreview(
  scene: Phaser.Scene,
  row: RowDefinition | null,
): Phaser.GameObjects.Container {
  const group = scene.add.container(0, 840);
  const cells = scene.add.graphics();
  for (let x = 0; x < 8; x++)
    cells.fillStyle(0x142632).fillRoundedRect(x * CELL + 4, 3, CELL - 8, 46, 3);
  group.add(cells);
  for (const bar of row?.bars ?? [])
    group.add(
      jewel(scene, bar)
        .setPosition(bar.x * CELL, 0)
        .setDisplaySize(bar.length * CELL, 52)
        .setAlpha(0.8),
    );
  return group;
}
