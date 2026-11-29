import type * as Phaser from 'phaser';
import type { EffectArea } from '@prismline/game-contracts';
import { COLORS } from '../art/textures';

export interface LightPoint {
  x: number;
  y: number;
}
/** Geometry is supplied by the transcript. Only light interpolation happens here. */
export function drawTargetFrame(
  g: Phaser.GameObjects.Graphics,
  area: EffectArea,
  origin: LightPoint,
  targets: readonly LightPoint[],
  progress: number,
  reduced: boolean,
): void {
  g.clear();
  const p = reduced ? 1 : progress;
  const alpha = reduced ? 0.22 * Math.sin(progress * Math.PI) : 0.85 * (1 - progress * 0.65);
  const line = (x: number, y: number, tx: number, ty: number, color: number, width = 3) => {
    for (const [w, a] of [
      [width * 5, 0.05],
      [width * 2, 0.15],
      [width, 0.7],
    ] as const)
      g.lineStyle(w, color, alpha * a).lineBetween(x, y, tx, ty);
  };
  const head = (x: number, y: number, color: number) => {
    for (const [r, a] of [
      [22, 0.04],
      [12, 0.13],
      [5, 0.7],
    ] as const)
      g.fillStyle(color, alpha * a).fillCircle(x, y, r);
  };
  switch (area.shape) {
    case 'beam': {
      const top = area.rows.length ? (Math.min(...area.rows) + 0.5) * 80 : origin.y;
      const y = origin.y + (top - origin.y) * p;
      for (const column of area.columns) {
        const x = (column + 0.5) * 80;
        line(x, origin.y, x, y, 0x83eaff, 4);
        head(x, y, 0xc8faff);
      }
      break;
    }
    case 'box': {
      const x = (area.xFrom + area.xTo + 1) * 40,
        y = (area.yFrom + area.yTo + 1) * 40;
      const w = (area.xTo - area.xFrom + 1) * 80,
        h = (area.yTo - area.yFrom + 1) * 80;
      // A pressure front expands rapidly, while energy falls off behind it.
      const radius = 1 - (1 - p) * (1 - p);
      for (const [scale, a] of [
        [1, 0.7],
        [0.85, 0.18],
        [0.65, 0.05],
      ] as const)
        g.lineStyle(3, 0xff9ddb, alpha * a).strokeEllipse(
          x,
          y,
          w * radius * scale,
          h * radius * scale,
        );
      g.fillStyle(0xff8ac7, alpha * 0.055).fillEllipse(x, y, w * radius, h * radius);
      break;
    }
    case 'row': {
      if (area.row === null) break;
      const x = 640 * p,
        y = (area.row + 0.5) * 80;
      line(Math.max(0, x - 220), y, x, y, 0xd3c2ff, 5);
      head(x, y, 0xf0dfff);
      for (let i = 1; i < 4; i++)
        line(Math.max(0, x - 180 - i * 20), y + i * 5, x - 15, y + i * 2, 0xb1b6ff, 1);
      break;
    }
    case 'drill':
      for (const hit of area.hits) {
        if (hit.row === null) continue;
        const x = (hit.column + 0.5) * 80,
          y = origin.y + ((hit.row + 0.5) * 80 - origin.y) * p * p;
        line(x, origin.y, x, y, 0x87f4ce, 2);
        head(x, y, 0xc6ffe5);
        for (let i = 0; i < 4; i++) {
          const yy = y - i * 13;
          line(x - 9, yy - 4, x + 9, yy + 4, 0x9cffdc, 2);
        }
      }
      break;
    case 'style': {
      const tint = parseInt(COLORS[(area.styleId ?? 0) % 5]?.slice(1) ?? 'b6a0ff', 16);
      for (const target of targets) {
        const x = origin.x + (target.x - origin.x) * p,
          y = origin.y + (target.y - origin.y) * p;
        line(origin.x, origin.y, x, y, tint, 3);
        line(origin.x + 3, origin.y - 2, x + 3, y - 2, 0x91dfff, 1);
        line(origin.x - 3, origin.y + 2, x - 3, y + 2, 0xffa9df, 1);
        head(x, y, tint);
      }
      break;
    }
  }
}
