export const GLASS = [
  ['#07217a', '#1f5bff', '#5aa8ff', '#e3f2ff'],
  ['#a82206', '#ff4511', '#ff9440', '#fff0d8'],
  ['#c5a100', '#ffe000', '#fff85c', '#fffbd6'],
  ['#7a0653', '#ff2a98', '#ff80c8', '#ffe6f4'],
  ['#03612f', '#10d066', '#70ffaa', '#e4ffee'],
] as const;

/** One continuous cut slab; opaque bevels surround a transmissive, planar face. */
export function glassGem(
  output: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: (typeof GLASS)[number],
): void {
  const [dark, mid, light, specular] = palette;
  const scale = output.getTransform().a;
  const surface = document.createElement('canvas');
  surface.width = Math.ceil(w * scale);
  surface.height = Math.ceil(h * scale);
  const c = surface.getContext('2d');
  if (!c) throw Error('Unable to bake glass body');
  c.scale(scale, scale);
  const polygon = (context: CanvasRenderingContext2D, points: number[][]) => {
    context.beginPath();
    points.forEach(([x = 0, y = 0], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.closePath();
  };
  const cut = (context: CanvasRenderingContext2D, inset: number, corner: number) => {
    polygon(context, [
      [inset + corner, inset],
      [w - inset - corner, inset],
      [w - inset, inset + corner],
      [w - inset, h - inset - corner],
      [w - inset - corner, h - inset],
      [inset + corner, h - inset],
      [inset, h - inset - corner],
      [inset, inset + corner],
    ]);
  };
  const gap = 1.5,
    bevel = h * 0.095,
    corner = h * 0.1;
  // Shadow lives only outside the body, so it cannot obscure transmission.
  output.save();
  output.beginPath();
  output.rect(0, 0, w, h);
  output.moveTo(gap + corner, gap);
  output.lineTo(w - gap - corner, gap);
  output.lineTo(w - gap, gap + corner);
  output.lineTo(w - gap, h - gap - corner);
  output.lineTo(w - gap - corner, h - gap);
  output.lineTo(gap + corner, h - gap);
  output.lineTo(gap, h - gap - corner);
  output.lineTo(gap, gap + corner);
  output.closePath();
  output.clip('evenodd');
  cut(output, gap, corner);
  output.fillStyle = dark;
  output.shadowColor = '#000000a0';
  output.shadowBlur = 2 * scale;
  output.shadowOffsetX = scale;
  output.shadowOffsetY = 2 * scale;
  output.fill();
  output.restore();

  cut(c, gap, corner);
  const body = c.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, light);
  body.addColorStop(0.1, mid);
  body.addColorStop(0.55, dark);
  body.addColorStop(0.87, mid);
  body.addColorStop(1, dark);
  c.fillStyle = body;
  c.fill();
  // Planar facets have sharp mitres, never a rounded or blurred tube.
  polygon(c, [
    [gap + corner, gap],
    [w - gap - corner, gap],
    [w - bevel - 4, bevel],
    [bevel + 4, bevel],
  ]);
  c.fillStyle = light;
  c.fill();
  polygon(c, [
    [gap, gap + corner],
    [bevel, bevel + 4],
    [bevel, h - bevel - 4],
    [gap, h - gap - corner],
  ]);
  const left = c.createLinearGradient(0, 0, 0, h);
  left.addColorStop(0, light);
  left.addColorStop(1, mid);
  c.fillStyle = left;
  c.fill();
  polygon(c, [
    [w - gap, gap + corner],
    [w - gap, h - gap - corner],
    [w - bevel, h - bevel - 4],
    [w - bevel, bevel + 4],
  ]);
  c.fillStyle = dark;
  c.fill();
  polygon(c, [
    [gap + corner, h - gap],
    [bevel + 4, h - bevel],
    [w - bevel - 4, h - bevel],
    [w - gap - corner, h - gap],
  ]);
  c.fillStyle = dark;
  c.fill();
  cut(c, bevel, 4);
  const face = c.createLinearGradient(0, bevel, 0, h - bevel);
  face.addColorStop(0, mix(mid, light, 0.45));
  face.addColorStop(0.35, mid);
  face.addColorStop(0.65, mid);
  face.addColorStop(1, mix(mid, light, 0.35));
  c.fillStyle = face;
  c.fill();
  c.strokeStyle = dark;
  c.lineWidth = 1.5;
  c.stroke();
  // Optical thickness is local to the core, never a dark band at the top.
  // An elliptical absorption field leaves light transmitted around every rim.
  c.save();
  c.clip();
  c.save();
  c.translate(w * 0.53, h * 0.53);
  c.scale(w * 0.52, h * 0.54);
  const core = c.createRadialGradient(0, 0, 0.08, 0, 0, 1);
  core.addColorStop(0, mix(dark, mid, 0.7));
  core.addColorStop(0.32, `${mix(dark, mid, 0.75)}d0`);
  core.addColorStop(1, `${mid}00`);
  c.fillStyle = core;
  c.fillRect(-2, -2, 4, 4);
  c.restore();
  // Two soft, hue-coloured transmitted light planes cross the entire slab.
  // Their coordinates depend on the bar, not cells; long bars have no tiles.
  const internal = c.createLinearGradient(w * 0.18, 0, w * 0.65, h);
  internal.addColorStop(0, `${light}00`);
  internal.addColorStop(0.17, `${light}00`);
  internal.addColorStop(0.3, `${light}a0`);
  internal.addColorStop(0.315, `${light}50`);
  internal.addColorStop(0.44, `${light}00`);
  internal.addColorStop(0.65, `${light}00`);
  internal.addColorStop(0.77, `${light}85`);
  internal.addColorStop(0.785, `${light}30`);
  internal.addColorStop(0.91, `${light}00`);
  internal.addColorStop(1, `${light}00`);
  c.globalCompositeOperation = 'screen';
  c.fillStyle = internal;
  c.fillRect(bevel, bevel, w - 2 * bevel, h - 2 * bevel);
  c.restore();
  // Narrow inner Fresnel and lit corner mitres connect face and cut facets.
  cut(c, bevel + 0.2, 4);
  c.strokeStyle = light;
  c.lineWidth = 2.5;
  c.stroke();
  c.beginPath();
  for (const [x, y, ix, iy] of [
    [gap + corner, gap, bevel + 4, bevel],
    [gap, gap + corner, bevel, bevel + 4],
    [w - gap - corner, gap, w - bevel - 4, bevel],
    [w - gap, gap + corner, w - bevel, bevel + 4],
    [gap, h - gap - corner, bevel, h - bevel - 4],
    [w - gap, h - gap - corner, w - bevel, h - bevel - 4],
    [gap + corner, h - gap, bevel + 4, h - bevel],
    [w - gap - corner, h - gap, w - bevel - 4, h - bevel],
  ]) {
    c.moveTo(x ?? 0, y ?? 0);
    c.lineTo(ix ?? 0, iy ?? 0);
  }
  c.strokeStyle = `${light}c0`;
  c.lineWidth = 0.8;
  c.stroke();
  // A single narrow, diagonal top-left reflection, wholly inside the face.
  polygon(c, [
    [bevel + 5, bevel + 7],
    [Math.min(w * 0.43, bevel + 48), bevel + 4],
    [Math.min(w * 0.43, bevel + 48) - 3, bevel + 6],
    [bevel + 5, bevel + 9],
  ]);
  const streak = c.createLinearGradient(bevel, 0, Math.min(w * 0.5, 70), 0);
  streak.addColorStop(0, `${specular}c0`);
  streak.addColorStop(1, `${light}00`);
  c.fillStyle = streak;
  c.fill();
  c.fillStyle = specular;
  polygon(c, [
    [bevel + 5, bevel + 5],
    [bevel + 10, bevel + 5],
    [bevel + 5, bevel + 8],
  ]);
  c.fill();
  // Smooth transmitted caustic: no hatching or repeated per-cell marks.
  const caustic = c.createLinearGradient(w * 0.15, 0, w * 0.85, 0);
  caustic.addColorStop(0, `${light}00`);
  caustic.addColorStop(0.5, `${light}bd`);
  caustic.addColorStop(1, `${light}00`);
  c.fillStyle = caustic;
  c.fillRect(bevel + 4, h - bevel - 2, w - 2 * bevel - 8, 1.5);
  // Remove backing alpha from the entire flat core. Facets stay opaque.
  c.save();
  c.globalCompositeOperation = 'destination-out';
  cut(c, bevel + 1, 4);
  c.fillStyle = '#0000002e';
  c.fill();
  c.restore();
  cut(c, gap + 0.5, corner);
  c.strokeStyle = mid;
  c.lineWidth = 1;
  c.stroke();
  c.beginPath();
  c.moveTo(gap + corner, gap + 1);
  c.lineTo(w - gap - corner, gap + 1);
  c.moveTo(gap + 1, gap + corner);
  c.lineTo(gap + 1, h - gap - corner);
  c.strokeStyle = light;
  c.lineWidth = 1;
  c.stroke();
  output.drawImage(surface, 0, 0, w, h);
}

function mix(from: string, to: string, amount: number): string {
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
