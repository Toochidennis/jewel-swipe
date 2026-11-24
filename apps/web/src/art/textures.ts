import type * as Phaser from 'phaser';
export const COLORS = ['#ef526f', '#20c8bb', '#efae43', '#498eea', '#9870e4'] as const;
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
        const path = () => {
          c.beginPath();
          c.moveTo(14, 5);
          c.lineTo(w - 14, 5);
          c.lineTo(w - 5, 14);
          c.lineTo(w - 5, 64);
          c.lineTo(w - 14, 73);
          c.lineTo(14, 73);
          c.lineTo(5, 64);
          c.lineTo(5, 14);
          c.closePath();
        };
        c.shadowColor = '#000b';
        c.shadowBlur = 5;
        c.shadowOffsetY = 4;
        path();
        c.fillStyle = color;
        c.fill();
        c.shadowColor = 'transparent';
        c.save();
        path();
        c.clip();
        const gradient = c.createLinearGradient(0, 5, 0, 74);
        gradient.addColorStop(0, '#ffffff88');
        gradient.addColorStop(0.18, color);
        gradient.addColorStop(0.55, color);
        gradient.addColorStop(1, '#051824');
        c.fillStyle = gradient;
        c.fillRect(0, 0, w, 80);
        const polygon = (points: number[], fill: string) => {
          c.beginPath();
          points.forEach((v, i) => {
            if (i % 2 === 0) {
              const y = points[i + 1] ?? 0;
              if (i === 0) c.moveTo(v, y);
              else c.lineTo(v, y);
            }
          });
          c.closePath();
          c.fillStyle = fill;
          c.fill();
        };
        polygon([5, 14, 14, 5, w - 14, 5, w - 25, 17, 24, 17, 16, 58, 5, 64], '#ffffff32');
        polygon([16, 58, w - 17, 58, w - 5, 64, w - 14, 73, 14, 73, 5, 64], '#071b3655');
        for (let i = 0; i < length; i++)
          polygon(
            [20 + i * 80, 18, 66 + i * 80, 18, 40 + i * 80, 59],
            i % 2 ? '#ffffff12' : '#ffffff20',
          );
        polygon([8, 34, w - 7, 24, w - 7, 34, 8, 48], '#ffffff1c');
        const shine = c.createLinearGradient(12, 0, w - 10, 0);
        shine.addColorStop(0, '#fff');
        shine.addColorStop(0.35, '#ffffff65');
        shine.addColorStop(1, '#ffffff08');
        c.strokeStyle = shine;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(15, 7);
        c.lineTo(w - 15, 7);
        c.stroke();
        c.restore();
        path();
        c.strokeStyle = color;
        c.lineWidth = 1;
        c.stroke();
      });
    }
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
