export const GLASS = [
  ['#07217a', '#1f5bff', '#5aa8ff', '#e3f2ff'],
  ['#7d0f04', '#ff4511', '#ff9440', '#fff0d8'],
  ['#8f4b00', '#ffb300', '#ffe53d', '#fffbd6'],
  ['#7a0653', '#ff2a98', '#ff80c8', '#ffe6f4'],
  ['#03612f', '#10d066', '#70ffaa', '#e4ffee'],
] as const;

/** One optical body per bar. Compositing and shadows run only at bake time. */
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
  const path = (context: CanvasRenderingContext2D, inset = 4) => {
    context.beginPath();
    context.roundRect(inset, inset, w - inset * 2, h - inset * 2, h * 0.22);
  };
  // Exterior-only shadows cannot leave a black backing behind the clear core.
  output.save();
  output.beginPath();
  output.rect(0, 0, w, h);
  output.roundRect(4, 4, w - 8, h - 8, h * 0.22);
  output.clip('evenodd');
  path(output);
  output.fillStyle = mid;
  output.shadowColor = `${mid}59`;
  output.shadowBlur = h * 0.35 * scale;
  output.fill();
  output.shadowColor = '#0000008c';
  output.shadowBlur = h * 0.25 * scale;
  output.shadowOffsetY = h * 0.08 * scale;
  output.fill();
  output.restore();

  c.save();
  path(c);
  c.clip();
  const body = c.createLinearGradient(0, 4, 0, h - 4);
  body.addColorStop(0, `${dark}f2`);
  body.addColorStop(0.35, mid);
  body.addColorStop(1, mix(mid, light, 0.3));
  c.fillStyle = body;
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(w / 2, h * 0.48);
  c.scale(w / 2, h * 0.6);
  const core = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  core.addColorStop(0, `${dark}8c`);
  core.addColorStop(1, `${dark}00`);
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = core;
  c.fillRect(-1, -1, 2, 2);
  c.restore();

  const rim = c.createLinearGradient(4, 4, w, h);
  rim.addColorStop(0, light);
  rim.addColorStop(0.4, light);
  rim.addColorStop(1, mid);
  path(c, 7);
  c.strokeStyle = rim;
  c.globalAlpha = 0.8;
  c.lineWidth = h * 0.12;
  c.shadowColor = light;
  c.shadowBlur = 2 * scale;
  c.stroke();
  c.globalAlpha = 1;
  c.shadowBlur = 0;
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.shadowColor = `${dark}99`;
  c.shadowBlur = h * 0.2 * scale;
  c.shadowOffsetY = h * 0.06 * scale;
  c.fillStyle = dark;
  c.beginPath();
  c.rect(-h, -h, w + h * 2, h * 3);
  c.roundRect(9, 9, w - 18, h - 18, h * 0.18);
  c.fill('evenodd');
  c.restore();
  const refraction = c.createLinearGradient(0, 15, 0, h * 0.7);
  refraction.addColorStop(0, `${dark}40`);
  refraction.addColorStop(1, `${dark}00`);
  path(c, 13);
  c.fillStyle = refraction;
  c.fill();

  c.save();
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = 0.7;
  const caustic = c.createLinearGradient(w * 0.225, 0, w * 0.775, 0);
  caustic.addColorStop(0, `${light}00`);
  caustic.addColorStop(0.5, light);
  caustic.addColorStop(1, `${light}00`);
  c.fillStyle = caustic;
  c.shadowColor = light;
  c.shadowBlur = 2 * scale;
  c.beginPath();
  c.ellipse(w / 2, h * 0.82, w * 0.275, h * 0.05, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // Restrict pale highlights to a narrow streak and a few sharp speculars.
  const streak = c.createLinearGradient(0, h * 0.13, 0, h * 0.31);
  streak.addColorStop(0, '#ffffff8c');
  streak.addColorStop(1, '#ffffff00');
  c.fillStyle = streak;
  c.beginPath();
  c.roundRect(w * 0.15, h * 0.13, w * 0.7, h * 0.18, h * 0.09);
  c.fill();
  c.fillStyle = `${specular}f2`;
  c.beginPath();
  c.ellipse(18, 15, 7, 2, -0.2, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(13, 21, 1.4, 0, Math.PI * 2);
  c.fill();
  if (w >= h * 3) {
    c.beginPath();
    c.ellipse(w * 0.65, 15, 4, 1.3, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  // Transmission varies only from centre to edge, never by sprite alpha.
  c.save();
  c.globalCompositeOperation = 'destination-in';
  c.translate(w / 2, h / 2);
  c.scale(w / 2, h / 2);
  const transmission = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  transmission.addColorStop(0, '#ffffffc7');
  transmission.addColorStop(0.45, '#ffffffe0');
  transmission.addColorStop(1, '#ffffffff');
  c.fillStyle = transmission;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
  output.drawImage(surface, 0, 0, w, h);
  path(output);
  output.strokeStyle = `${dark}cc`;
  output.lineWidth = 1.25;
  output.stroke();
  output.save();
  output.beginPath();
  output.rect(0, 0, w, h / 2);
  output.clip();
  path(output, 4.75);
  output.strokeStyle = `${light}e6`;
  output.lineWidth = 1;
  output.stroke();
  output.restore();
}

function mix(from: string, to: string, amount: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((offset) => {
        const a = parseInt(from.slice(offset, offset + 2), 16);
        const b = parseInt(to.slice(offset, offset + 2), 16);
        return Math.round(a + (b - a) * amount)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}
