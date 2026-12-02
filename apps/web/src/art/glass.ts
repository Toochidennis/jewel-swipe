/**
 * [deep, body, lit face, specular, rim]. The rim is a deeper, hue-shifted tone for the
 * bevels (a red frame on orange glass, orange on yellow, royal blue on cyan), which is
 * what makes the face read as a separate, luminous pane.
 */
export const GLASS = [
  ['#0c2a9a', '#1fb0ff', '#8fe6ff', '#f0fcff', '#1a44e0'],
  ['#8f1200', '#ff6a12', '#ffb43c', '#fff4dc', '#e42405'],
  ['#9a5200', '#ffc400', '#fff27a', '#fffbe2', '#ff8c00'],
  ['#8a0a52', '#ff62bc', '#ffbde8', '#fff1f9', '#e0198f'],
  ['#0f6a0c', '#5ee020', '#c6ff6c', '#f4ffe4', '#24a012'],
] as const;

type Palette = (typeof GLASS)[number];
type Ctx = CanvasRenderingContext2D;

/** Bevel width as a share of the cell height; the lit face sits inside it. */
export const BEVEL = 0.17;

/**
 * A cut jewel as in the reference recording: a bright outer lip, a dark outline,
 * four solid bevels lit from the top-left with corner mitre facets (the top-left
 * one catches a white highlight), and a clean octagonal face of pure colour
 * crossed by one soft light plane. Squares and long bars share the same cut;
 * there is no table or inner square, and long bars are one continuous body.
 */
export function glassGem(output: Ctx, w: number, h: number, palette: Palette): void {
  const [dark, mid, light, specular, rim] = palette;
  const c = output;
  const lip = 1,
    o = 4.2,
    b = h * BEVEL,
    k = h * 0.085;
  // Outer lip (a thin bright edge) and the dark outline inside it.
  rounded(c, lip, lip, w - 2 * lip, h - 2 * lip, 3);
  c.fillStyle = mix(rim, light, 0.45);
  c.fill();
  rounded(c, lip + 1.4, lip + 1.4, w - 2 * lip - 2.8, h - 2 * lip - 2.8, 2);
  c.fillStyle = mix(dark, '#000000', 0.35);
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
    [[tl, tr, t1, t0], vertical(c, o, b, mix(rim, specular, 0.45), mix(rim, light, 0.45))],
    [[tr, br, r1, r0], vertical(c, o, h - o, rim, mix(rim, dark, 0.3))],
    [[br, bl, b0, b1], vertical(c, h - b, h - o, mix(rim, dark, 0.35), mix(rim, dark, 0.6))],
    [[bl, tl, l0, l1], vertical(c, o, h - o, mix(rim, light, 0.3), rim)],
    [[tl, t0, l0], specular],
    [[tr, r0, t1], mix(rim, specular, 0.55)],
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

  // The face: pure colour, a touch brighter at the top, lit by one soft plane.
  polygon(c, face);
  c.save();
  c.clip();
  c.fillStyle = vertical(c, b, h - b, mix(mid, light, 0.22), mid);
  c.fillRect(b, b, w - 2 * b, h - 2 * b);
  const fh = h - 2 * b;
  // Light gathers in the middle of the pane and deepens toward its cut edge.
  c.save();
  c.translate(w / 2, h / 2);
  c.scale((w - 2 * b) * 0.55, fh * 0.62);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, `${light}a0`);
  glow.addColorStop(0.6, `${light}30`);
  glow.addColorStop(1, `${rim}50`);
  c.fillStyle = glow;
  c.fillRect(-1.2, -1.2, 2.4, 2.4);
  c.restore();
  const plane = (x0: number, span: number, alpha: string) => {
    polygon(c, [
      [x0, h - b],
      [x0 + fh * 1.1, b],
      [x0 + fh * 1.1 + span, b],
      [x0 + span * 0.9, h - b],
    ]);
    // Soft edges: the plane fades in and out across its width, so it never draws a line.
    const soft = c.createLinearGradient(x0, 0, x0 + span + fh * 0.5, 0);
    soft.addColorStop(0, `${specular}00`);
    soft.addColorStop(0.5, `${specular}${alpha}`);
    soft.addColorStop(1, `${specular}00`);
    c.fillStyle = soft;
    c.fill();
  };
  // One broad plane per ~1.5 cells, so long bars keep the same rhythm without tiling.
  const count = Math.max(1, Math.round(w / (h * 1.5)));
  for (let i = 0; i < count; i++) {
    const x0 = b + ((w - 2 * b) * (i + 0.15)) / count;
    plane(x0, fh * 0.9, '30');
    // Squares keep one clean plane; a second band would read as a cut facet.
    if (w > h * 1.01) plane(x0 + fh * 0.25, fh * 0.35, '24');
  }
  c.restore();
  polygon(c, face);
  c.strokeStyle = `${mix(light, specular, 0.5)}e0`;
  c.lineWidth = 1.3;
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
