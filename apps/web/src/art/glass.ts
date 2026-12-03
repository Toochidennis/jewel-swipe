/**
 * [deep, body, lit face, specular, rim]. The rim is a deeper, hue-shifted tone for the
 * bevels (a red frame on orange glass, orange on yellow, royal blue on cyan), which is
 * what makes the face read as a separate, luminous pane.
 */
export const GLASS = [
  ['#1446c4', '#3cc8ff', '#aef0ff', '#f4feff', '#2a66f0'],
  ['#b02a00', '#ff8a30', '#ffcb70', '#fff7e6', '#f04818'],
  ['#b06a00', '#ffd63c', '#fff6a0', '#fffcea', '#ffa21a'],
  ['#a01a68', '#ff80cc', '#ffd2f0', '#fff5fb', '#ec3aa0'],
  ['#1c8212', '#7aea3c', '#d8ff90', '#f7ffec', '#3cb424'],
] as const;

type Palette = (typeof GLASS)[number];
type Ctx = CanvasRenderingContext2D;

/** Bevel width as a share of the cell height; the lit face sits inside it. */
export const BEVEL = 0.17;

/**
 * A cut jewel as in the reference recording: a crisp dark edge (no bright lip,
 * which read as a cell border), four solid bevels lit from the top-left with corner
 * mitre facets (the top-left one catches a white highlight), and a clean octagonal
 * face of clear colour crossed by one crisp reflection. Squares and long bars share the same cut;
 * there is no table or inner square, and long bars are one continuous body.
 */
export function glassGem(output: Ctx, w: number, h: number, palette: Palette): void {
  const [dark, mid, light, specular, rim] = palette;
  const c = output;
  const lip = 1,
    o = 2.8,
    b = h * BEVEL,
    k = h * 0.085;
  // A crisp dark edge only: no bright outer lip, which read as a cell border line.
  rounded(c, lip, lip, w - 2 * lip, h - 2 * lip, 3);
  c.fillStyle = mix(dark, '#000000', 0.4);
  c.fill();
  // Face octagon, then four bevels and four corner facets between them.
  const face = [
    [b + k, b],
    [w - b - k, b],
    [w - b, b + k],
    [w - b, h - b - k],
    [w - b - k, h - b],
    [b + k, h - b],
    [b, h - b - k],
    [b, b + k],
  ] as const;
  const [t0, t1, r0, r1, b1, b0, l1, l0] = face;
  const tl = [o, o] as const,
    tr = [w - o, o] as const,
    br = [w - o, h - o] as const,
    bl = [o, h - o] as const;
  const facets: [readonly (readonly number[])[], string | CanvasGradient][] = [
    [[tl, tr, t1, t0], vertical(c, o, b, mix(light, specular, 0.15), mix(mid, light, 0.35))],
    [[tr, br, r1, r0], vertical(c, o, h - o, rim, mix(rim, dark, 0.3))],
    [[br, bl, b0, b1], vertical(c, h - b, h - o, mix(rim, dark, 0.35), mix(rim, dark, 0.6))],
    [[bl, tl, l0, l1], vertical(c, o, h - o, mix(rim, mid, 0.45), rim)],
    [[tl, t0, l0], specular],
    [[tr, r0, t1], mix(light, specular, 0.35)],
    [[br, b1, r1], mix(rim, dark, 0.5)],
    [[bl, l1, b0], mix(rim, dark, 0.2)],
  ];
  for (const [points, fill] of facets) {
    polygon(c, points);
    c.fillStyle = fill;
    c.fill();
  }
  // A faint shimmer along the lower bevel, as light leaks through the glass.
  c.save();
  polygon(c, [br, bl, b0, b1]);
  c.clip();
  const leak = c.createLinearGradient(o, 0, w - o, 0);
  leak.addColorStop(0, `${light}00`);
  leak.addColorStop(0.35, `${light}40`);
  leak.addColorStop(0.6, `${light}00`);
  c.fillStyle = leak;
  c.fillRect(o, h - b, w - 2 * o, b);
  c.restore();

  // The face: saturated colour, a touch brighter at the top, deeper toward the bottom right.
  polygon(c, face);
  c.save();
  c.clip();
  // A clean, clear pane: light at the top settling into pure body colour.
  const fill = c.createLinearGradient(0, b, 0, h - b);
  fill.addColorStop(0, mix(mid, light, 0.45));
  fill.addColorStop(0.45, mid);
  fill.addColorStop(1, mix(mid, rim, 0.12));
  c.fillStyle = fill;
  c.fillRect(b, b, w - 2 * b, h - 2 * b);
  // One crisp crystal reflection per ~1.5 cells, so long bars never tile.
  const count = Math.max(1, Math.round(w / (h * 1.5)));
  const span = (w - 2 * b) / count;
  for (let i = 0; i < count; i++) {
    const x = b + span * i;
    polygon(c, [
      [x + span * 0.12, h - b],
      [x + span * 0.55, b],
      [x + span * 0.8, b],
      [x + span * 0.37, h - b],
    ]);
    c.fillStyle = `${specular}38`;
    c.fill();
    // Two short brushed streaks high in the pane, as on the reference glass.
    const fh = h - 2 * b;
    c.strokeStyle = `${specular}40`;
    c.lineWidth = 1.2;
    c.lineCap = 'round';
    for (const shift of [0, 0.09]) {
      c.beginPath();
      c.moveTo(x + span * (0.2 + shift), b + fh * 0.45);
      c.lineTo(x + span * (0.42 + shift), b + fh * 0.08);
      c.stroke();
    }
  }
  c.restore();
  polygon(c, face);
  c.strokeStyle = `${mix(light, specular, 0.6)}f0`;
  c.lineWidth = 1.4;
  c.stroke();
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
