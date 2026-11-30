import type * as Phaser from 'phaser';
import type { Bar, SpecialKind } from '@prismline/game-contracts';
import { bountyValue } from '@prismline/game-engine';
import { CELL, jewelKey } from './textures';

type Point = readonly [number, number];
/** Original normalized line engravings. No reference-game artwork. */
export const SPECIAL_ART: Record<
  SpecialKind,
  { color: number; paths: readonly (readonly Point[])[]; description: string }
> = {
  spark: {
    color: 0xffdb69,
    paths: [
      [
        [0, -1],
        [0.25, -0.25],
        [1, 0],
        [0.25, 0.25],
        [0, 1],
        [-0.25, 0.25],
        [-1, 0],
        [-0.25, -0.25],
        [0, -1],
      ],
    ],
    description: 'A spark of extra points when cleared.',
  },
  beam: {
    color: 0x72dfff,
    paths: [
      [
        [-0.6, -0.25],
        [0, -1],
        [0.6, -0.25],
      ],
      [
        [0, -1],
        [0, 1],
      ],
      [
        [-0.6, 0.5],
        [-0.6, 1],
      ],
      [
        [0.6, 0.5],
        [0.6, 1],
      ],
    ],
    description: 'Sends light upward through its marked columns.',
  },
  surge: {
    color: 0xff9d61,
    paths: [
      [
        [0.2, -1],
        [-0.7, 0.15],
        [-0.1, 0.15],
        [-0.3, 1],
        [0.8, -0.25],
        [0.15, -0.25],
        [0.2, -1],
      ],
    ],
    description: 'Adds another wave bonus. Up to two per wave.',
  },
  nova: {
    color: 0xff86c4,
    paths: [
      [
        [0, -1],
        [0.25, -0.5],
        [0.8, -0.8],
        [0.5, -0.2],
        [1, 0],
        [0.5, 0.25],
        [0.8, 0.8],
        [0.2, 0.5],
        [0, 1],
        [-0.25, 0.5],
        [-0.8, 0.8],
        [-0.5, 0.2],
        [-1, 0],
        [-0.5, -0.25],
        [-0.8, -0.8],
        [-0.2, -0.5],
        [0, -1],
      ],
    ],
    description: 'A local blast removes glass in the marked box.',
  },
  comet: {
    color: 0xb3adff,
    paths: [
      [
        [-1, -0.85],
        [0.4, 0.1],
      ],
      [
        [-1, -0.2],
        [0.05, 0.5],
      ],
      [
        [-0.5, -1],
        [0.75, -0.1],
      ],
      [
        [0.4, 0.1],
        [0.95, 0.3],
        [0.75, 0.85],
        [0.15, 1],
        [-0.05, 0.5],
        [0.4, 0.1],
      ],
    ],
    description: 'Streaks across the top occupied row.',
  },
  drill: {
    color: 0xa7f0dc,
    paths: [
      [
        [-0.65, -1],
        [0.65, -1],
        [0.5, 0.5],
        [0, 1],
        [-0.5, 0.5],
        [-0.65, -1],
      ],
      [
        [-0.55, -0.55],
        [0.55, -0.85],
      ],
      [
        [-0.5, 0],
        [0.5, -0.3],
      ],
      [
        [-0.4, 0.5],
        [0.45, 0.2],
      ],
    ],
    description: 'Bores to the nearest glass below each column, else above.',
  },
  bounty: {
    color: 0xffde82,
    paths: [
      [
        [-0.65, -0.7],
        [0, -1],
        [0.65, -0.7],
        [0.85, 0],
        [0.65, 0.7],
        [0, 1],
        [-0.65, 0.7],
        [-0.85, 0],
        [-0.65, -0.7],
      ],
      [
        [0.25, -0.45],
        [-0.25, -0.45],
        [-0.3, 0],
        [0.3, 0],
        [0.25, 0.45],
        [-0.3, 0.45],
      ],
      [
        [0, -0.65],
        [0, 0.65],
      ],
    ],
    description: 'Its engraved value grows each turn it survives.',
  },
  prism: {
    color: 0xc7b1ff,
    paths: [
      [
        [0, -1],
        [1, 0.8],
        [-1, 0.8],
        [0, -1],
      ],
      [
        [0, -1],
        [0, 0.3],
        [1, 0.8],
      ],
      [
        [0, 0.3],
        [-1, 0.8],
      ],
    ],
    description: 'Refracts into the most common glass colour.',
  },
  magnet: {
    color: 0xff9bc1,
    paths: [
      [
        [-0.85, -1],
        [-0.85, 0.25],
        [-0.6, 0.8],
        [0, 1],
        [0.6, 0.8],
        [0.85, 0.25],
        [0.85, -1],
        [0.3, -1],
        [0.3, 0.2],
        [0, 0.45],
        [-0.3, 0.2],
        [-0.3, -1],
        [-0.85, -1],
      ],
      [
        [-0.85, -0.5],
        [-0.3, -0.5],
      ],
      [
        [0.3, -0.5],
        [0.85, -0.5],
      ],
    ],
    description: 'Draws the nearest row above toward its anchor.',
  },
  guardian: {
    color: 0x8fe8ff,
    paths: [
      [
        [0, -1],
        [0.85, -0.65],
        [0.7, 0.35],
        [0, 1],
        [-0.7, 0.35],
        [-0.85, -0.65],
        [0, -1],
      ],
      [
        [-0.4, 0],
        [-0.1, 0.35],
        [0.45, -0.35],
      ],
    ],
    description: 'Banks a shield that clears the top row to save a run.',
  },
};

export function etchGlyph(
  c: CanvasRenderingContext2D,
  kind: SpecialKind,
  x: number,
  y: number,
  size: number,
  weight = 1,
): void {
  c.save();
  c.translate(x, y);
  c.scale(size / 2, size / 2);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (const [offset, color, width] of [
    [-0.035, '#05051ce0', 0.19],
    [0.025, '#e4fbffcf', 0.095],
  ] as const) {
    c.save();
    c.translate(offset, offset);
    c.strokeStyle = color;
    c.lineWidth = width * weight;
    for (const path of SPECIAL_ART[kind].paths) {
      c.beginPath();
      path.forEach(([px, py], index) => (index ? c.lineTo(px, py) : c.moveTo(px, py)));
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}

/** Lazy composites reuse the approved glass pixels, without per-cell seams or overlays. */
export function specialTexture(
  scene: Phaser.Scene,
  bar: Pick<Bar, 'length' | 'styleId' | 'special' | 'bountyAge'>,
  preview = false,
): string {
  const base = jewelKey(bar.styleId, bar.length);
  if (!bar.special) return base;
  const source = scene.textures.get(base).getSourceImage() as HTMLCanvasElement;
  const key = `${base}-${bar.special}-${bar.bountyAge ?? 0}${preview ? '-preview' : ''}-${source.width}`;
  if (scene.textures.exists(key)) return key;
  const width = bar.length * CELL,
    height = preview ? 28 : CELL;
  const density = source.width / width;
  const texture = scene.textures.createCanvas(key, source.width, Math.ceil(height * density));
  if (!texture) throw Error('Unable to create etched glass');
  const c = texture.context;
  c.scale(density, density);
  c.drawImage(source, 0, 0, width, height);
  const bounty = bar.special === 'bounty';
  // NEXT glyphs are small on phones: etch them larger and heavier so thin contours still read.
  etchGlyph(
    c,
    bar.special,
    width / 2 - (bounty ? 13 : 0),
    height / 2,
    preview ? 24 : 34,
    preview ? 1.4 : 1,
  );
  if (bounty) {
    c.font = `bold ${preview ? 19 : 23}px sans-serif`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = '#071127';
    c.fillText(String(bountyValue(bar.bountyAge ?? 0)), width / 2 + 6, height / 2 + 1);
    c.fillStyle = '#fff2bc';
    c.fillText(String(bountyValue(bar.bountyAge ?? 0)), width / 2 + 5, height / 2);
  }
  texture.refresh();
  return key;
}
