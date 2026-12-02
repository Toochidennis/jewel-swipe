/** [deep frame, body, lit face, specular]. Saturated, luminous jewel glass. */
export const GLASS = [
  ['#0b2f9e', '#1f86ff', '#7fd6ff', '#effbff'],
  ['#a31a00', '#ff5a12', '#ffb240', '#fff4dc'],
  ['#b06e00', '#ffbe00', '#fff06a', '#fffbe2'],
  ['#9c0f5c', '#ff4fae', '#ffb2e2', '#fff1f9'],
  ['#14700f', '#4ad41c', '#bbff62', '#f4ffe4'],
] as const;

type Palette = (typeof GLASS)[number];
type Ctx = CanvasRenderingContext2D;

/** Bevel width as a share of the cell height; the lit face sits inside it. */
export const BEVEL = 0.155;

/**
 * One continuous cut jewel: a dark outline, four lit bevels with mitred corners
 * and a luminous face that glows from inside with soft, curved reflections.
 * Long bars are one body (no per-cell tiling); squares show a table cut.
 */
export function glassGem(output: Ctx, w: number, h: number, palette: Palette): void {
  const [dark, mid, light, specular] = palette;
  const g = 1,
    b = h * BEVEL,
    r = h * 0.07;
  const c = output;
  c.save();
  // Soft contact shadow under the body only.
  rounded(c, g, g + 1, w - 2 * g, h - 2 * g, r);
  c.shadowColor = '#05001c8c';
  c.shadowBlur = h * 0.05;
  c.shadowOffsetY = h * 0.02;
  c.fillStyle = mix(dark, '#000000', 0.45);
  c.fill();
  c.restore();

  // Outline, then the bevel ring.
  rounded(c, g, g, w - 2 * g, h - 2 * g, r);
  c.fillStyle = mix(dark, '#000000', 0.3);
  c.fill();
  const o = g + 1.4;
  c.save();
  rounded(c, o, o, w - 2 * o, h - 2 * o, r * 0.8);
  c.clip();
  const facets: [number[][], string | CanvasGradient][] = [
    [
      [
        [o, o],
        [w - o, o],
        [w - b, b],
        [b, b],
      ],
      vertical(c, o, b, mix(light, specular, 0.45), mix(light, mid, 0.05)),
    ],
    [
      [
        [o, o],
        [b, b],
        [b, h - b],
        [o, h - o],
      ],
      vertical(c, o, h - o, mix(light, mid, 0.1), mix(mid, light, 0.15)),
    ],
    [
      [
        [w - o, o],
        [w - o, h - o],
        [w - b, h - b],
        [w - b, b],
      ],
      vertical(c, o, h - o, mix(mid, dark, 0.3), mix(mid, dark, 0.6)),
    ],
    [
      [
        [o, h - o],
        [b, h - b],
        [w - b, h - b],
        [w - o, h - o],
      ],
      vertical(c, h - b, h - o, mix(mid, dark, 0.55), dark),
    ],
  ];
  for (const [points, fill] of facets) {
    polygon(c, points);
    c.fillStyle = fill;
    c.fill();
  }
  // Mitres catch a hairline of light; the outer lip is lit from the top-left.
  c.beginPath();
  for (const [x, y, ix, iy] of [
    [o, o, b, b],
    [w - o, o, w - b, b],
    [o, h - o, b, h - b],
    [w - o, h - o, w - b, h - b],
  ] as const) {
    c.moveTo(x, y);
    c.lineTo(ix, iy);
  }
  c.strokeStyle = `${specular}70`;
  c.lineWidth = 0.9;
  c.stroke();
  c.beginPath();
  c.moveTo(o + r, o + 0.6);
  c.lineTo(w - o - r, o + 0.6);
  c.moveTo(o + 0.6, o + r);
  c.lineTo(o + 0.6, h - o - r);
  c.strokeStyle = `${specular}b0`;
  c.lineWidth = 1.1;
  c.stroke();
  c.restore();

  // The face: an internal glow, brightest just below centre, deepening to the rim.
  const fw = w - 2 * b,
    fh = h - 2 * b;
  rounded(c, b, b, fw, fh, h * 0.03);
  c.save();
  c.clip();
  c.fillStyle = mid;
  c.fillRect(b, b, fw, fh);
  c.save();
  c.translate(w / 2, b + fh * 0.56);
  c.scale(Math.max(fw * 0.62, fh * 0.75), fh * 0.75);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, mix(mid, light, 0.62));
  glow.addColorStop(0.45, mix(mid, light, 0.32));
  glow.addColorStop(0.8, mid);
  glow.addColorStop(1, mix(mid, dark, 0.3));
  c.fillStyle = glow;
  c.fillRect(-2, -2, 4, 4);
  c.restore();
  if (w <= h * 1.01) squareCut(c, b, fw, fh, light, dark, specular);
  // Sky reflection on the upper face and a cooler shadow along the lower edge.
  c.fillStyle = vertical(c, b, b + fh * 0.5, `${specular}3a`, `${specular}00`);
  c.fillRect(b, b, fw, fh * 0.5);
  c.fillStyle = vertical(c, h - b - fh * 0.22, h - b, `${dark}00`, `${dark}40`);
  c.fillRect(b, h - b - fh * 0.22, fw, fh * 0.22);
  swooshes(c, w, h, b, fh, specular);
  c.restore();
  // A thin luminous rim inside the face edge, as cut glass refracts its bevel.
  rounded(c, b + 0.8, b + 0.8, fw - 1.6, fh - 1.6, h * 0.025);
  c.strokeStyle = `${specular}c8`;
  c.lineWidth = 1.2;
  c.stroke();
  rounded(c, b, b, fw, fh, h * 0.03);
  c.strokeStyle = `${mix(dark, mid, 0.4)}b0`;
  c.lineWidth = 0.8;
  c.stroke();
  // Point glints on the upper mitres, as in a polished stone.
  for (const [x, y, s, alpha] of [
    [b + 0.5, b + 0.5, h * 0.085, 'f2'],
    [w - b - 0.5, b + 0.5, h * 0.055, 'a0'],
  ] as const) {
    const dir = x < w / 2 ? 1 : -1;
    polygon(c, [
      [x - dir * s * 0.55, y - s * 0.55],
      [x + dir * s, y],
      [x, y + s],
    ]);
    c.fillStyle = `${specular}${alpha}`;
    c.fill();
  }
}

/** Table cut on a square: four faint kite facets meeting a lit table. */
function squareCut(
  c: Ctx,
  b: number,
  fw: number,
  fh: number,
  light: string,
  dark: string,
  specular: string,
): void {
  const t = fw * 0.24,
    x0 = b,
    y0 = b,
    x1 = b + fw,
    y1 = b + fh;
  const tx0 = x0 + t,
    ty0 = y0 + t,
    tx1 = x1 - t,
    ty1 = y1 - t;
  const shades: [number[][], string][] = [
    [
      [
        [x0, y0],
        [x1, y0],
        [tx1, ty0],
        [tx0, ty0],
      ],
      `${specular}30`,
    ],
    [
      [
        [x0, y0],
        [tx0, ty0],
        [tx0, ty1],
        [x0, y1],
      ],
      `${light}26`,
    ],
    [
      [
        [x1, y0],
        [x1, y1],
        [tx1, ty1],
        [tx1, ty0],
      ],
      `${dark}26`,
    ],
    [
      [
        [x0, y1],
        [tx0, ty1],
        [tx1, ty1],
        [x1, y1],
      ],
      `${dark}38`,
    ],
  ];
  for (const [points, fill] of shades) {
    polygon(c, points);
    c.fillStyle = fill;
    c.fill();
  }
  c.beginPath();
  for (const [x, y, ix, iy] of [
    [x0, y0, tx0, ty0],
    [x1, y0, tx1, ty0],
    [x0, y1, tx0, ty1],
    [x1, y1, tx1, ty1],
  ] as const) {
    c.moveTo(x, y);
    c.lineTo(ix, iy);
  }
  c.rect(tx0, ty0, tx1 - tx0, ty1 - ty0);
  c.strokeStyle = `${specular}45`;
  c.lineWidth = 0.8;
  c.stroke();
}

/** Soft curved reflections that sweep across the whole bar, never per cell. */
function swooshes(c: Ctx, w: number, h: number, b: number, fh: number, specular: string): void {
  const top = b,
    bottom = b + fh;
  const count = Math.max(1, Math.round(w / (h * 1.35)));
  const step = (w - 2 * b) / count;
  for (let i = 0; i < count; i++) {
    const x = b + step * (i + 0.28),
      lean = fh * 0.9,
      width = h * 0.13;
    c.beginPath();
    c.moveTo(x, bottom);
    c.quadraticCurveTo(x + lean * 0.35, top + fh * 0.45, x + lean, top);
    c.lineTo(x + lean + width, top);
    c.quadraticCurveTo(x + lean * 0.35 + width, top + fh * 0.5, x + width * 0.6, bottom);
    c.closePath();
    const band = c.createLinearGradient(x, 0, x + lean + width, 0);
    band.addColorStop(0, `${specular}00`);
    band.addColorStop(0.5, `${specular}2e`);
    band.addColorStop(1, `${specular}0a`);
    c.fillStyle = band;
    c.fill();
    c.beginPath();
    c.moveTo(x + width * 1.6, bottom - fh * 0.05);
    c.quadraticCurveTo(x + lean * 0.4 + width * 1.6, top + fh * 0.5, x + lean + width * 1.9, top);
    c.strokeStyle = `${specular}3a`;
    c.lineWidth = 0.9;
    c.stroke();
  }
}

function vertical(c: Ctx, y0: number, y1: number, from: string, to: string): CanvasGradient {
  const gradient = c.createLinearGradient(0, y0, 0, y1);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  return gradient;
}

function polygon(c: Ctx, points: readonly (readonly number[])[]): void {
  c.beginPath();
  points.forEach(([x = 0, y = 0], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

function rounded(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

export function mix(from: string, to: string, amount: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((offset) => {
        const a = parseInt(from.slice(offset, offset + 2), 16),
          b = parseInt(to.slice(offset, offset + 2), 16);
        return Math.round(a + (b - a) * amount)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}
