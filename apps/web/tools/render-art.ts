/**
 * Renders the app icons, favicon, share image and store screenshots into apps/web/public.
 * The jewels are drawn by the game's own glassGem cut, so the art always matches the board.
 *
 *   node apps/web/tools/render-art.ts [running game URL for screenshots]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import ts from 'typescript';

const web = fileURLToPath(new URL('..', import.meta.url));
const out = (path: string) => `${web}public/${path}`;
mkdirSync(out('icons'), { recursive: true });
mkdirSync(out('screenshots'), { recursive: true });

const glass = ts
  .transpileModule(readFileSync(`${web}src/art/glass.ts`, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  .outputText.replace(/^export /gm, '');
const require = createRequire(import.meta.url);
const font = readFileSync(
  require.resolve('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
).toString('base64');

/** Draws a 3×3 board of jewels (the same layout everywhere) into a square of `size` px. */
const page = `<!doctype html><style>
@font-face { font-family: Manrope; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 200 800; }
body { margin: 0; background: transparent; }
</style><body><script>
${glass}
const LAYOUT = [[0, 0, 2, 0], [2, 0, 1, 3], [0, 1, 1, 2], [1, 1, 2, 4], [0, 2, 3, 1]];
function board(c, x, y, size) {
  const cell = size / 3;
  for (const [col, row, length, style] of LAYOUT) {
    c.save();
    c.translate(x + col * cell, y + row * cell);
    c.scale(cell / 80, cell / 80);
    glassGem(c, length * 80, 80, GLASS[style]);
    c.restore();
  }
}
function tile(size, { inset, radius, glow }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  c.beginPath();
  c.roundRect(0, 0, size, size, radius * size);
  c.fillStyle = '#230c55';
  c.fill();
  if (glow) {
    const g = c.createRadialGradient(size / 2, size * 0.45, 0, size / 2, size / 2, size * 0.7);
    g.addColorStop(0, '#5a2aa0');
    g.addColorStop(1, '#230c5500');
    c.fillStyle = g;
    c.fill();
  }
  const inner = size * (1 - 2 * inset);
  board(c, size * inset, size * inset, inner);
  return canvas.toDataURL('image/png');
}
function share() {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const c = canvas.getContext('2d');
  const g = c.createRadialGradient(840, 300, 0, 840, 300, 700);
  g.addColorStop(0, '#4a2290');
  g.addColorStop(1, '#1b0a40');
  c.fillStyle = g;
  c.fillRect(0, 0, 1200, 630);
  board(c, 690, 105, 420);
  c.fillStyle = '#f4feff';
  c.font = '800 104px Manrope';
  c.fillText('Prismline', 80, 290);
  c.fillStyle = '#d9c2ff';
  c.font = '600 38px Manrope';
  c.fillText('Jewel slide puzzle', 84, 360);
  c.fillStyle = '#a58bd6';
  c.font = '500 28px Manrope';
  c.fillText('Slide · Drop · Clear rows', 84, 420);
  return canvas.toDataURL('image/jpeg', 0.9);
}
</script></body>`;

const browser = await chromium.launch();
const tab = await browser.newPage();
await tab.setContent(page);
await tab.evaluate(() => document.fonts.load('800 104px Manrope'));
const png = (data: string) => Buffer.from(data.split(',')[1] ?? '', 'base64');
const render = (expression: string) => tab.evaluate(expression).then((d) => png(String(d)));

// "any" icons keep rounded corners; maskable and Apple icons are full-bleed squares whose
// jewels sit inside the 80% safe zone, because the platform applies its own mask.
writeFileSync(
  out('icons/icon-192.png'),
  await render(`tile(192, { inset: 0.12, radius: 0.22, glow: true })`),
);
writeFileSync(
  out('icons/icon-512.png'),
  await render(`tile(512, { inset: 0.12, radius: 0.22, glow: true })`),
);
writeFileSync(
  out('icons/maskable-512.png'),
  await render(`tile(512, { inset: 0.2, radius: 0, glow: true })`),
);
writeFileSync(
  out('icons/apple-touch-icon.png'),
  await render(`tile(180, { inset: 0.14, radius: 0, glow: true })`),
);
writeFileSync(out('og-image.jpg'), await render('share()'));

// favicon.ico: one 32×32 PNG inside an ICO container (supported by every current browser).
const favicon = await render(`tile(32, { inset: 0.06, radius: 0.2, glow: false })`);
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(favicon.length, 14);
header.writeUInt32LE(22, 18);
writeFileSync(out('favicon.ico'), Buffer.concat([header, favicon]));

const game = process.argv[2];
if (game) {
  for (const [name, width, height, scale] of [
    ['phone', 360, 740, 2],
    ['desktop', 1280, 800, 1],
  ] as const) {
    const shot = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale,
    });
    await shot.goto(game);
    await shot.waitForTimeout(2500);
    await shot.screenshot({ path: out(`screenshots/${name}.jpg`), quality: 85 });
    await shot.close();
  }
}
await browser.close();
