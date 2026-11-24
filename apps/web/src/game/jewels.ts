import * as Phaser from 'phaser';
import type { Bar, RowDefinition } from '@prismline/game-contracts';

export const CELL = 80;
const COLORS = [0xff7185, 0x43d4d0, 0xffc66d, 0x6daefb, 0xb49afa] as const;
/** One continuous faceted silhouette per rigid bar; no cell-by-cell jewel sprites. */
export function jewel(
  scene: Phaser.Scene,
  bar: Pick<Bar, 'length' | 'styleId'>,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const color = COLORS[bar.styleId % COLORS.length] ?? COLORS[0];
  const w = bar.length * CELL - 8,
    h = CELL - 10;
  const points = (coordinates: number[][]) =>
    coordinates.map(([x = 0, y = 0]) => new Phaser.Math.Vector2(x, y));
  g.fillStyle(0x050e16, 0.65).fillRoundedRect(4, 8, w, h, 10);
  g.fillStyle(color).fillPoints(
    points([
      [4, 14],
      [14, 4],
      [w - 6, 4],
      [w + 4, 14],
      [w + 4, h - 6],
      [w - 6, h + 4],
      [14, h + 4],
      [4, h - 6],
    ]),
    true,
  );
  g.fillStyle(0xffffff, 0.22).fillPoints(
    points([
      [14, 4],
      [w - 6, 4],
      [w - 16, 16],
      [24, 16],
    ]),
    true,
  );
  g.fillStyle(0xffffff, 0.11).fillPoints(
    points([
      [4, 14],
      [14, 4],
      [24, 16],
      [16, h - 12],
      [4, h - 6],
    ]),
    true,
  );
  g.fillStyle(0x061725, 0.23).fillPoints(
    points([
      [16, h - 12],
      [w - 12, h - 12],
      [w - 6, h + 4],
      [14, h + 4],
      [4, h - 6],
    ]),
    true,
  );
  g.fillStyle(0xffffff, 0.07).fillPoints(
    points([
      [24, 16],
      [w - 16, 16],
      [w - 35, h - 12],
      [38, h - 12],
    ]),
    true,
  );
  g.lineStyle(1.5, 0xffffff, 0.38).lineBetween(15, 5, w - 7, 5);
  g.lineStyle(1, 0x071824, 0.45).lineBetween(17, h - 11, w - 14, h - 11);
  // A small cut mark adds a non-colour material cue without implying matching rules.
  g.lineStyle(2, 0xffffff, 0.35)
    .lineBetween(w / 2 - 4, 29, w / 2 + 2, 23)
    .lineBetween(w / 2 + 2, 23, w / 2 + 8, 29);
  return g;
}

export function drawPreview(
  scene: Phaser.Scene,
  row: RowDefinition | null,
): Phaser.GameObjects.Container {
  const group = scene.add.container(0, 864);
  const cells = scene.add.graphics();
  for (let x = 0; x < 8; x++)
    cells.fillStyle(0x1b303c).fillRoundedRect(x * CELL + 3, 4, CELL - 6, CELL - 8, 7);
  group.add(cells);
  for (const bar of row?.bars ?? []) group.add(jewel(scene, bar).setPosition(bar.x * CELL, 0));
  return group;
}
