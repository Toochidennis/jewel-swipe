import type * as Phaser from 'phaser';
export const COLORS = ['#19bfff', '#ff632d', '#ffcf26', '#f653c6', '#71e52e'] as const;
export const CELL = 80;
export const jewelKey = (style: number, length: number) => `crystal-${style % 5}-${length}`;
/** Baked at device pixel density, only at boot and resize. */
export function bakeTextures(scene: Phaser.Scene, density: number): void {
  const canvas = (
    key: string,
    w: number,
    h: number,
    paint: (c: CanvasRenderingContext2D) => void,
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
  for (const [style, color] of COLORS.entries())
    for (let length = 1; length <= 4; length++) {
      canvas(jewelKey(style, length), length * CELL, CELL, (c) => {
        const w = length * CELL;
        const rounded = (x: number, y: number, width: number, height: number, r: number) => {
          c.beginPath();
          c.roundRect(x, y, width, height, r);
        };
        // Continuous moulded glass: one pillow across the entire bar.
        rounded(2, 2, w - 4, 76, 9);
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = '#100825aa';
        c.lineWidth = 3;
        c.stroke();
        const rim = c.createLinearGradient(0, 3, 0, 77);
        rim.addColorStop(0, '#ffffffc9');
        rim.addColorStop(0.13, color);
        rim.addColorStop(0.78, color);
        rim.addColorStop(1, '#00000075');
        rounded(5, 4, w - 10, 71, 7);
        c.fillStyle = rim;
        c.fill();
        const pillow = c.createLinearGradient(0, 12, 0, 69);
        pillow.addColorStop(0, '#ffffff88');
        pillow.addColorStop(0.35, color);
        pillow.addColorStop(0.72, color);
        pillow.addColorStop(1, '#ffffff38');
        rounded(11, 12, w - 22, 55, 8);
        c.fillStyle = pillow;
        c.fill();
        c.strokeStyle = '#ffffff55';
        c.lineWidth = 1.5;
        c.stroke();
        c.beginPath();
        c.moveTo(13, 20);
        c.bezierCurveTo(w * 0.28, 10, w * 0.65, 28, w - 14, 15);
        c.lineTo(w - 18, 29);
        c.bezierCurveTo(w * 0.63, 41, w * 0.3, 22, 13, 30);
        c.closePath();
        c.fillStyle = '#ffffff38';
        c.fill();
        const shine = c.createLinearGradient(10, 0, w - 10, 0);
        shine.addColorStop(0, '#fff');
        shine.addColorStop(0.55, '#ffffffb0');
        shine.addColorStop(1, '#ffffff20');
        c.beginPath();
        c.moveTo(12, 7);
        c.lineTo(w - 12, 7);
        c.strokeStyle = shine;
        c.lineWidth = 3;
        c.stroke();
        c.beginPath();
        c.moveTo(8, 15);
        c.lineTo(8, 36);
        c.strokeStyle = '#ffffff99';
        c.lineWidth = 2;
        c.stroke();
        // Tiny colour-independent cut marks remain readable in monochrome.
        for (let mark = 0; mark <= style; mark++) {
          c.beginPath();
          c.moveTo(w / 2 - style * 3 + mark * 6, 58);
          c.lineTo(w / 2 - style * 3 + mark * 6 + 2, 55);
          c.strokeStyle = '#ffffff65';
          c.lineWidth = 1.5;
          c.stroke();
        }
      });
    }
  for (let length = 1; length <= 4; length++)
    canvas(`stone-${length}`, length * CELL, CELL, (c) => {
      const w = length * CELL;
      c.beginPath();
      c.roundRect(2, 2, w - 4, 76, 9);
      const gradient = c.createLinearGradient(0, 0, 0, 80);
      gradient.addColorStop(0, '#a9a5b8');
      gradient.addColorStop(0.2, '#777489');
      gradient.addColorStop(1, '#383344');
      c.fillStyle = gradient;
      c.fill();
      c.strokeStyle = '#262131';
      c.lineWidth = 3;
      c.stroke();
      c.beginPath();
      c.roundRect(11, 12, w - 22, 55, 8);
      c.fillStyle = '#8d889b';
      c.fill();
      c.strokeStyle = '#b8b0c366';
      c.lineWidth = 2;
      c.stroke();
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
  for (const key of ['shard', 'dot', 'ring', 'glint'])
    canvas(key, 64, 64, (c) => {
      if (key === 'dot') {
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
      } else if (key === 'shard') {
        c.fillStyle = '#fff';
        c.beginPath();
        c.moveTo(12, 8);
        c.lineTo(48, 18);
        c.lineTo(55, 38);
        c.lineTo(22, 56);
        c.closePath();
        c.fill();
        c.fillStyle = '#ffffff88';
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
    });
}
