import type * as Phaser from 'phaser';
import { GLASS, glassGem } from './glass';
export const COLORS = GLASS.map((palette) => palette[1]);
export const CELL = 80;
export const jewelKey = (style: number, length: number) => `crystal-${style % 5}-${length}`;
/** Straight cuts and planar reflections, shared by coloured and petrified bars. */
function cutGem(c: CanvasRenderingContext2D, w: number, color: string): void {
  const edge = color.replace(/[\da-f]{2}/gi, (channel) =>
    Math.max(0, parseInt(channel, 16) - 90)
      .toString(16)
      .padStart(2, '0'),
  );
  const polygon = (points: readonly (readonly [number, number])[]) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  };
  const cut = (inset: number, corner: number) =>
    polygon([
      [inset + corner, inset],
      [w - inset - corner, inset],
      [w - inset, inset + corner],
      [w - inset, 80 - inset - corner],
      [w - inset - corner, 80 - inset],
      [inset + corner, 80 - inset],
      [inset, 80 - inset - corner],
      [inset, inset + corner],
    ]);
  cut(2, 4);
  c.fillStyle = edge;
  c.fill();
  c.strokeStyle = edge;
  c.lineWidth = 2;
  c.stroke();
  cut(5, 3);
  const rim = c.createLinearGradient(0, 5, 0, 75);
  rim.addColorStop(0, '#ffffffdc');
  rim.addColorStop(0.08, color);
  rim.addColorStop(0.5, color);
  rim.addColorStop(1, edge);
  c.fillStyle = rim;
  c.fill();
  c.strokeStyle = '#ffffff88';
  c.lineWidth = 1;
  c.stroke();
  // Wide outer facets join the inset raised face at sharp mitres.
  polygon([
    [6, 7],
    [w - 6, 7],
    [w - 16, 17],
    [16, 17],
  ]);
  c.fillStyle = '#ffffff83';
  c.fill();
  polygon([
    [6, 7],
    [16, 17],
    [16, 63],
    [6, 73],
  ]);
  c.fillStyle = '#ffffff40';
  c.fill();
  polygon([
    [w - 6, 7],
    [w - 16, 17],
    [w - 16, 63],
    [w - 6, 73],
  ]);
  c.fillStyle = '#00000040';
  c.fill();
  polygon([
    [6, 73],
    [16, 63],
    [w - 16, 63],
    [w - 6, 73],
  ]);
  c.fillStyle = '#00000030';
  c.fill();
  cut(15, 6);
  c.fillStyle = color;
  c.fill();
  const face = c.createLinearGradient(0, 15, 0, 65);
  face.addColorStop(0, '#ffffff28');
  face.addColorStop(0.45, '#ffffff48');
  face.addColorStop(1, '#00000015');
  c.fillStyle = face;
  c.fill();
  c.strokeStyle = '#ffffffe0';
  c.lineWidth = 1;
  c.stroke();
  c.save();
  c.clip();
  const reflection = c.createLinearGradient(16, 16, w * 0.7, 65);
  reflection.addColorStop(0, '#ffffff80');
  reflection.addColorStop(0.55, '#ffffff33');
  reflection.addColorStop(1, '#ffffff00');
  polygon([
    [15, 17],
    [w * 0.78, 17],
    [w * 0.51, 41],
    [w * 0.32, 47],
    [15, 31],
  ]);
  c.fillStyle = reflection;
  c.fill();
  polygon([
    [w * 0.55, 61],
    [w - 15, 42],
    [w - 15, 63],
    [w * 0.7, 65],
  ]);
  c.fillStyle = '#ffffff20';
  c.fill();
  c.beginPath();
  c.moveTo(w * 0.43, 17);
  c.lineTo(w * 0.3, 30);
  c.moveTo(w * 0.55, 17);
  c.lineTo(w * 0.42, 30);
  c.strokeStyle = '#ffffff40';
  c.lineWidth = 1;
  c.stroke();
  c.restore();
  polygon([
    [7, 8],
    [22, 8],
    [16, 17],
    [7, 23],
  ]);
  c.fillStyle = '#f4ffff';
  c.fill();
}
/** Effect sprites are sized by their texture, and their scales were tuned at this density. */
const EFFECT_DENSITY = 2;
/** Baked at device pixel density, only at boot and resize. */
export function bakeTextures(scene: Phaser.Scene, board: number): void {
  // Jewels, stones and cracks (always drawn with setDisplaySize) bake at exactly the
  // board's pixel density, so they land 1:1 on screen and stay sharp.
  const exact = Math.max(0.5, board);
  const canvas = (
    key: string,
    w: number,
    h: number,
    paint: (c: CanvasRenderingContext2D) => void,
    density = exact,
  ) => {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const texture = scene.textures.createCanvas(
      key,
      Math.ceil(w * density),
      Math.ceil(h * density),
    );
    if (!texture) throw Error('Unable to create crystal texture');
    const c = texture.context;
    c.scale(density, density);
    paint(c);
    texture.refresh();
  };
  for (const [style, palette] of GLASS.entries())
    for (let length = 1; length <= 4; length++) {
      canvas(jewelKey(style, length), length * CELL, CELL, (c) => {
        const w = length * CELL;
        glassGem(c, w, CELL, palette);
      });
    }
  for (let length = 1; length <= 4; length++)
    canvas(`cracks-${length}`, length * CELL, CELL, (c) => {
      c.strokeStyle = '#ffffffcc';
      c.lineWidth = 1.1;
      const w = length * CELL;
      // One asymmetric fracture network spans the body, including long bars.
      for (let branch = 0; branch < 3; branch++) {
        const x = w * (0.14 + branch * 0.27);
        c.beginPath();
        const y = 30 + ((branch * 17) % 23);
        c.moveTo(x, y);
        c.lineTo(x + w * 0.12, y + 8);
        c.lineTo(x + w * 0.23, 29 + ((branch * 11) % 20));
        c.lineTo(Math.min(w - 10, x + w * 0.32), 15 + branch * 18);
        c.moveTo(x + w * 0.12, y + 8);
        c.lineTo(x + w * 0.08, 12 + branch * 24);
        c.moveTo(x + w * 0.23, 29 + ((branch * 11) % 20));
        c.lineTo(x + w * 0.19, 66 - branch * 21);
        c.stroke();
      }
    });
  for (let length = 1; length <= 4; length++)
    canvas(`stone-${length}`, length * CELL, CELL, (c) => {
      const w = length * CELL;
      cutGem(c, w, '#817e98');
      for (let i = 0; i < length * 24; i++) {
        c.fillStyle = i % 2 ? '#ffffff10' : '#100a2118';
        c.fillRect(12 + ((i * 37) % (w - 25)), 14 + ((i * 23) % 50), 2, 2);
      }
      c.beginPath();
      c.moveTo(w * 0.35, 13);
      c.lineTo(w * 0.4, 30);
      c.lineTo(w * 0.32, 38);
      c.strokeStyle = '#29223644';
      c.lineWidth = 1;
      c.stroke();
    });
  for (const key of ['shard', 'dot', 'ring', 'glint', 'coin', 'gem'])
    canvas(
      key,
      64,
      64,
      (c) => {
        if (key === 'coin') {
          // A gold coin for the Bounty fountain: rim, face and one highlight.
          const face = c.createRadialGradient(24, 22, 2, 32, 32, 30);
          face.addColorStop(0, '#fff8d0');
          face.addColorStop(0.45, '#ffd24a');
          face.addColorStop(1, '#b07a10');
          c.fillStyle = '#7a4f06';
          c.beginPath();
          c.arc(32, 32, 30, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = face;
          c.beginPath();
          c.arc(32, 32, 26, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = '#fff3b8';
          c.lineWidth = 3;
          c.beginPath();
          c.arc(32, 32, 18, 0, Math.PI * 2);
          c.stroke();
        } else if (key === 'dot') {
          const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
          g.addColorStop(0, '#fff');
          g.addColorStop(0.25, '#ffffff80');
          g.addColorStop(1, '#ffffff00');
          c.fillStyle = g;
          c.fillRect(0, 0, 64, 64);
        } else if (key === 'ring') {
          c.strokeStyle = '#fff';
          c.lineWidth = 5;
          c.beginPath();
          c.arc(32, 32, 27, 0, Math.PI * 2);
          c.stroke();
        } else if (key === 'gem') {
          // A faceted crystal chunk in greys, so a tint gives it the jewel's own colour
          // with lit and shaded facets, as in the reference burst.
          const facet = (points: number[][], fill: string) => {
            c.fillStyle = fill;
            c.beginPath();
            points.forEach(([x = 0, y = 0], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
            c.closePath();
            c.fill();
          };
          const centre = [30, 30];
          const rim = [
            [20, 6],
            [46, 10],
            [58, 30],
            [44, 54],
            [18, 56],
            [6, 32],
          ];
          const tones = ['#ffffff', '#e2e2e2', '#a4a4a4', '#7c7c7c', '#b8b8b8', '#f2f2f2'];
          rim.forEach((point, i) =>
            facet([centre, point, rim[(i + 1) % rim.length] ?? point], tones[i] ?? '#ccc'),
          );
          facet(
            [
              [22, 14],
              [34, 16],
              [26, 28],
            ],
            '#ffffff',
          );
        } else if (key === 'shard') {
          c.fillStyle = '#999';
          c.beginPath();
          c.moveTo(12, 8);
          c.lineTo(48, 18);
          c.lineTo(55, 38);
          c.lineTo(22, 56);
          c.closePath();
          c.fill();
          c.fillStyle = '#fff';
          c.beginPath();
          c.moveTo(12, 8);
          c.lineTo(32, 30);
          c.lineTo(22, 56);
          c.closePath();
          c.fill();
        } else {
          c.fillStyle = '#fff';
          c.beginPath();
          c.moveTo(32, key === 'glint' ? 0 : 10);
          c.lineTo(39, 27);
          c.lineTo(64, 32);
          c.lineTo(38, 38);
          c.lineTo(32, 64);
          c.lineTo(26, 39);
          c.lineTo(0, 32);
          c.lineTo(26, 26);
          c.closePath();
          c.fill();
        }
      },
      EFFECT_DENSITY,
    );
}
