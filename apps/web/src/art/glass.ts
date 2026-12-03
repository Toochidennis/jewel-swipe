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

/** Bevel width as a share of the cell height; the glowing face sits inside it. */
export const BEVEL = 0.15;

/**
 * A pure, polished glass jewel: a softly rounded body whose rim melts into a face
 * that glows from inside, a broad gloss across the top, one soft light sheen and a
 * single point of sparkle. Every transition is blurred (no facet lines, no mitres),
 * so the jewel reads as one smooth piece of glass. Long bars are one continuous body.
 */
export function glassGem(output: Ctx, w: number, h: number, palette: Palette): void {
  const [dark, mid, light, specular, rim] = palette;
  const c = output;
  const lip = 1,
    r = h * 0.22,
    b = h * BEVEL;
  // The body: a rounded slab, lit from above and deepening below.
  rounded(c, lip, lip, w - 2 * lip, h - 2 * lip, r);
  const body = c.createLinearGradient(0, lip, 0, h - lip);
  body.addColorStop(0, mix(rim, specular, 0.55));
  body.addColorStop(0.3, mix(rim, light, 0.25));
  body.addColorStop(0.75, rim);
  body.addColorStop(1, mix(rim, dark, 0.55));
  c.fillStyle = body;
  c.fill();
  c.save();
  rounded(c, lip, lip, w - 2 * lip, h - 2 * lip, r);
  c.clip();
  // The face, blurred into the rim so the cut never shows as a line.
  soft(c, b * 0.9, mix(mid, light, 0.2), () =>
    rounded(c, b, b * 1.1, w - 2 * b, h - 2.1 * b, r * 0.6),
  );
  // Light gathers in the middle of the glass and fades toward the rim.
  c.save();
  c.translate(w / 2, h * 0.54);
  c.scale((w - 2 * b) * 0.58, (h - 2 * b) * 0.62);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, `${light}c0`);
  glow.addColorStop(0.55, `${light}40`);
  glow.addColorStop(1, `${light}00`);
  c.fillStyle = glow;
  c.fillRect(-1.2, -1.2, 2.4, 2.4);
  c.restore();
  // A deeper tone settles along the bottom, as in thick glass.
  soft(c, b * 0.8, `${mix(rim, dark, 0.4)}90`, () =>
    rounded(c, b * 0.4, h - b * 1.1, w - 0.8 * b, b * 1.4, b * 0.6),
  );
  // One broad, soft sheen per ~1.5 cells, so long bars keep the rhythm without tiling.
  const fh = h - 2 * b;
  const count = Math.max(1, Math.round(w / (h * 1.5)));
  for (let i = 0; i < count; i++) {
    const x0 = b + ((w - 2 * b) * (i + 0.2)) / count;
    soft(c, fh * 0.22, `${specular}30`, () => {
      c.beginPath();
      c.moveTo(x0, h - b);
      c.lineTo(x0 + fh * 1.1, b);
      c.lineTo(x0 + fh * 1.5, b);
      c.lineTo(x0 + fh * 0.4, h - b);
      c.closePath();
    });
  }
  // The gloss: a broad, soft highlight across the top of the glass.
  soft(c, b * 0.7, `${specular}b0`, () =>
    rounded(c, b * 0.9, lip + b * 0.25, w - 1.8 * b, h * 0.2, h * 0.1),
  );
  // One point of sparkle where the light enters.
  soft(c, 3, `${specular}`, () => {
    c.beginPath();
    c.ellipse(b * 1.25, b * 1.05, h * 0.05, h * 0.035, -0.5, 0, Math.PI * 2);
  });
  c.restore();
  // A fine, bright rim, so the silhouette reads crisp against the board.
  rounded(c, lip + 0.6, lip + 0.6, w - 2 * lip - 1.2, h - 2 * lip - 1.2, r - 0.6);
  c.strokeStyle = `${mix(light, specular, 0.4)}b0`;
  c.lineWidth = 1.2;
  c.stroke();
}

/**
 * Fills the shape built by `path` blurred by `blur` user-space pixels. Only the
 * shadow is drawn (the shape itself is offset far off-canvas), which blurs in every
 * browser without relying on `ctx.filter`.
 */
function soft(c: Ctx, blur: number, color: string, path: () => void): void {
  const scale = c.getTransform().a || 1;
  const away = 4096;
  c.save();
  c.shadowColor = color;
  c.shadowBlur = blur * scale;
  c.shadowOffsetX = away * scale;
  c.translate(-away, 0);
  path();
  c.fillStyle = '#000';
  c.fill();
  c.restore();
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
