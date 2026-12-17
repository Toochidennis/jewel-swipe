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

/** Stone centre on a one-cell Bounty, as a share of the bar height (value sits below). */
export const BOUNTY_STACK_Y = 0.39;
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/**
 * A special is a jewel set into the glass: a coloured aura inside the face, a
 * metal bezel around a dark well, and a faceted round stone in the type's
 * colour with its symbol engraved on top. `size` is the stone's diameter.
 */
export function paintSpecial(
  c: CanvasRenderingContext2D,
  kind: SpecialKind,
  x: number,
  y: number,
  size: number,
  auraWidth: number,
): void {
  const color = hex(SPECIAL_ART[kind].color);
  const r = size / 2;
  c.save();
  // Aura: the stone lights the glass around it.
  c.globalCompositeOperation = 'lighter';
  c.save();
  c.translate(x, y);
  c.scale(Math.max(auraWidth / 2, r * 1.6), r * 1.6);
  const aura = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  aura.addColorStop(0, `${color}90`);
  aura.addColorStop(0.45, `${color}38`);
  aura.addColorStop(1, `${color}00`);
  c.fillStyle = aura;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
  c.globalCompositeOperation = 'source-over';
  // Bezel: a bright metal ring with a dark inner lip.
  c.beginPath();
  c.arc(x, y + r * 0.06, r * 1.16, 0, Math.PI * 2);
  c.fillStyle = '#0a0420a0';
  c.fill();
  const metal = c.createLinearGradient(x - r, y - r, x + r, y + r);
  metal.addColorStop(0, '#ffffff');
  metal.addColorStop(0.3, '#ffeeb0');
  metal.addColorStop(0.62, '#d9a93a');
  metal.addColorStop(1, '#fff6d6');
  c.beginPath();
  c.arc(x, y, r * 1.08, 0, Math.PI * 2);
  c.fillStyle = metal;
  c.fill();
  c.beginPath();
  c.arc(x, y, r * 0.98, 0, Math.PI * 2);
  c.fillStyle = '#1a0c33';
  c.fill();
  // Stone: an octagonal brilliant, lit from the top-left, glowing from its core.
  const corners = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    return [x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93] as const;
  });
  c.beginPath();
  corners.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
  c.closePath();
  const body = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.22, color);
  body.addColorStop(0.75, saturate(color));
  body.addColorStop(1, darken(saturate(color), 0.22));
  c.fillStyle = body;
  c.fill();
  // Crown facets alternate light and shade around a lit table.
  corners.forEach(([px, py], i) => {
    const [qx, qy] = corners[(i + 1) % 8] ?? corners[0] ?? [x, y];
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(qx, qy);
    c.lineTo(x + (qx - x) * 0.5, y + (qy - y) * 0.5);
    c.lineTo(x + (px - x) * 0.5, y + (py - y) * 0.5);
    c.closePath();
    c.fillStyle = i % 2 ? '#ffffff40' : '#00000022';
    if (i >= 4 && i <= 6) c.fillStyle = i % 2 ? '#ffffff20' : '#00000030';
    c.fill();
  });
  c.beginPath();
  corners.forEach(([px, py], i) => {
    const tx = x + (px - x) * 0.5,
      ty = y + (py - y) * 0.5;
    if (i) c.lineTo(tx, ty);
    else c.moveTo(tx, ty);
  });
  c.closePath();
  c.strokeStyle = '#ffffff60';
  c.lineWidth = Math.max(0.6, size * 0.018);
  c.stroke();
  // Specular stars on the crown.
  c.beginPath();
  c.ellipse(x - r * 0.42, y - r * 0.48, r * 0.2, r * 0.11, -0.6, 0, Math.PI * 2);
  c.fillStyle = '#ffffffe8';
  c.fill();
  c.restore();
}

/** Pushes a pastel type colour toward its pure hue so the stone stays vivid. */
function saturate(color: string): string {
  const channels = [1, 3, 5].map((o) => parseInt(color.slice(o, o + 2), 16));
  const max = Math.max(...channels),
    min = Math.min(...channels);
  return (
    '#' +
    channels
      .map((v) =>
        Math.round(max === min ? v : ((v - min) / (max - min)) * max * 0.92 + 8)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

function darken(color: string, amount: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((o) =>
        Math.round(parseInt(color.slice(o, o + 2), 16) * (1 - amount))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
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
  // A one-cell Bounty cannot fit stone and value side by side: stack them.
  const stacked = bounty && !preview && bar.length === 1;
  const x = width / 2 - (bounty && !stacked ? (preview ? 12 : 20) : 0),
    y = stacked ? height * BOUNTY_STACK_Y : height / 2;
  paintSpecial(c, bar.special, x, y, preview ? 24 : stacked ? 32 : 46, width * 0.8);
  // NEXT glyphs are small on phones: etch them larger and heavier so thin contours still read.
  etchGlyph(c, bar.special, x, y, preview ? 24 : stacked ? 21 : 30, preview ? 1.4 : 1.15);
  if (stacked) {
    const value = String(bountyValue(bar.bountyAge ?? 0));
    c.font = '800 16px Manrope Variable, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = '#1a0c33';
    c.strokeText(value, x, height * 0.76);
    c.fillStyle = '#fff2bc';
    c.fillText(value, x, height * 0.76);
  } else if (bounty) {
    c.font = `800 ${preview ? 19 : 25}px Manrope Variable, sans-serif`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const value = String(bountyValue(bar.bountyAge ?? 0));
    c.lineWidth = preview ? 3 : 4;
    c.strokeStyle = '#1a0c33';
    c.strokeText(value, x + (preview ? 15 : 31), height / 2 + 1);
    c.fillStyle = '#fff2bc';
    c.fillText(value, x + (preview ? 15 : 31), height / 2 + 1);
  }
  texture.refresh();
  return key;
}
