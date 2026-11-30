import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { stateChecksum, type ReplayData, type SpecialKind } from '@prismline/game-contracts';
import { test, expect, idle, read, drag, required, type DebugWindow } from './helpers';
import type { Page, TestInfo } from '@playwright/test';

const require = createRequire(import.meta.url);
const dir = dirname(require.resolve('@prismline/game-contracts/fixtures/replay.cr004-beam.json'));
const fixtures = readdirSync(dir)
  .filter((f) => /^replay\.cr004-.*\.json$/.test(f))
  .map((file) => ({
    name: file.slice(13, -5),
    data: (JSON.parse(readFileSync(join(dir, file), 'utf8')) as { data: ReplayData }).data,
  }));
const kinds: SpecialKind[] = [
  'spark',
  'beam',
  'surge',
  'nova',
  'comet',
  'drill',
  'bounty',
  'prism',
  'magnet',
  'guardian',
];

async function launch(page: Page, name: string) {
  await page.goto(`/?seed=1&replay=${name}`);
  await expect(page.locator('canvas')).toBeVisible();
  await idle(page);
  if (await page.locator('#encounter-close').isVisible())
    await page.locator('#encounter-close').click();
}
async function record(page: Page, fullResolution = false) {
  await page.evaluate((fullResolution) => {
    const frames: { ms: number; stage: string; canvas: HTMLCanvasElement }[] = [];
    Reflect.set(window, '__specialFrames', frames);
    Reflect.set(window, '__specialRecording', true);
    const start = performance.now();
    let next = start + 1000 / 30;
    const sample = (now: number) => {
      if (!Reflect.get(window, '__specialRecording')) return;
      if (now < next) {
        requestAnimationFrame(sample);
        return;
      }
      next += 1000 / 30;
      const source = document.querySelector('canvas');
      if (!source) throw Error('Missing framebuffer');
      const stage = (window as unknown as DebugWindow).__prismline.playbackStage();
      const full = fullResolution && stage.startsWith('special-');
      const canvas = document.createElement('canvas');
      canvas.width = full ? source.width : 160;
      canvas.height = full ? Math.round((source.height * 800) / 832) : 200;
      const c = canvas.getContext('2d');
      if (!c) throw Error('Missing copy context');
      c.drawImage(
        source,
        0,
        0,
        source.width,
        (source.height * 800) / 832,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      frames.push({
        ms: performance.now() - start,
        stage,
        canvas,
      });
      if (frames.length < 180) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, fullResolution);
}
async function saveStrip(page: Page, info: TestInfo, name: string) {
  const result = await page.evaluate(() => {
    Reflect.set(window, '__specialRecording', false);
    const frames = Reflect.get(window, '__specialFrames') as {
      ms: number;
      stage: string;
      canvas: HTMLCanvasElement;
    }[];
    const selected = frames.filter((f) => f.stage.startsWith('special-'));
    const items = selected.length ? selected : frames;
    const width = items[0]?.canvas.width ?? 160;
    const height = items[0]?.canvas.height ?? 200;
    const columns = width > 160 ? 4 : 8;
    const canvas = document.createElement('canvas');
    canvas.width = columns * width;
    canvas.height = Math.ceil(items.length / columns) * (height + 24);
    const c = canvas.getContext('2d');
    if (!c) throw Error('Missing strip context');
    c.fillStyle = '#160c2b';
    c.fillRect(0, 0, canvas.width, canvas.height);
    items.forEach((f, i) => {
      const x = (i % columns) * width,
        y = Math.floor(i / columns) * (height + 24);
      c.drawImage(f.canvas, x, y + 24);
      c.fillStyle = '#fff';
      c.font = '9px sans-serif';
      c.fillText(`${Math.round(f.ms)}ms ${f.stage}`, x + 3, y + 15);
    });
    Reflect.set(window, '__specialFrames', []);
    const h = (window as unknown as DebugWindow).__prismline;
    return {
      png: canvas.toDataURL(),
      samples: frames.map(({ ms, stage }) => ({ ms, stage })),
      fps: h.fps(),
      targetCaptureFps: 30,
      frameWidth: width,
      frameHeight: height,
      turnMs: h.lastPlaybackMs(),
      timings: Reflect.get(h, 'lastPlaybackStages')() as unknown,
    };
  });
  await writeFile(
    `test-results/screenshots/${info.project.name}-glass-special-${name}-frames.png`,
    Buffer.from(required(result.png.split(',')[1]), 'base64'),
  );
  const { png: _, ...metrics } = result;
  void _;
  await writeFile(
    `test-results/screenshots/${info.project.name}-special-${name}-metrics.json`,
    JSON.stringify(metrics, null, 2),
  );
  expect(result.samples.length).toBeGreaterThan(3);
  return result;
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (this: HTMLCanvasElement, type: string, options?: Record<string, unknown>) {
        return Reflect.apply(original, this, [
          type,
          type.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options,
        ]);
      },
    });
  });
});

/** ADR-0021/0023 direction and fallback goldens: also on phone, with full-resolution strips. */
const directional = ['drill-bore-up', 'drill-fallback', 'beam-fallback'];
for (const { name, data } of fixtures) {
  test(`CR004 replay ${name}: canonical events, effects and endpoints`, async ({
    page,
    isMobile,
  }, info) => {
    test.setTimeout(150_000);
    test.skip(
      info.project.name !== 'desktop' &&
        !(info.project.name === 'phone' && directional.includes(name)) &&
        (!['phone', 'small'].includes(info.project.name) || !kinds.includes(name as SpecialKind)),
      'all goldens on desktop; ten kinds on phone and small; direction/fallback goldens on phone',
    );
    await launch(page, name);
    if (kinds.includes(name as SpecialKind)) {
      const initial = await read(page);
      await page.screenshot({
        path: `test-results/screenshots/${info.project.name}-glass-glyph-${name}.png`,
        clip: { ...initial.board, height: (initial.board.height * 832) / 800 },
      });
      const marked = required(initial.state.bars.find((b) => b.special === name));
      const cell = initial.board.width / 8;
      await page.screenshot({
        path: `test-results/screenshots/${info.project.name}-glass-glyph-${name}-crop.png`,
        clip: {
          x: initial.board.x + marked.x * cell,
          y: initial.board.y + marked.y * cell,
          width: marked.length * cell,
          height: cell,
        },
      });
    }
    for (const [index, step] of data.steps.entries()) {
      if (step.command.type === 'NewRun') continue;
      while (await page.locator('#encounter-close').isVisible())
        await page.locator('#encounter-close').click();
      expect((await read(page)).stage).toBe('idle');
      const fullResolution =
        ['desktop', 'phone'].includes(info.project.name) &&
        ['nova', 'drill', 'prism', 'beam', ...directional].includes(name);
      if (index === 0 || name.startsWith('guardian')) await record(page, fullResolution);
      if (step.command.type === 'SubmitMove')
        await drag(
          page,
          { blockId: step.command.blockId, targetX: step.command.targetX },
          isMobile,
        );
      else await page.locator('#advance').click();
      await idle(page);
      const after = await read(page);
      expect(after.stage).toBe('idle');
      expect(after.events).toEqual(step.events);
      expect(stateChecksum(after.state)).toBe(step.stateChecksum);
      expect(after.presentation.sort((a, b) => a.id - b.id)).toEqual(
        after.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
      );
      if (index === 0 || name.startsWith('guardian')) {
        const metrics = await saveStrip(
          page,
          info,
          index === 0 ? name : `${name}-turn${index + 1}`,
        );
        if (index === 0 && kinds.includes(name as SpecialKind))
          expect(metrics.samples.some((f) => f.stage.startsWith(`special-${name}`))).toBe(true);
        if (index === 0 && directional.includes(name))
          expect(
            metrics.samples.some((f) => f.stage.startsWith(`special-${name.split('-')[0]}`)),
          ).toBe(true);
        if (index === 0 && fullResolution) {
          expect(metrics.frameWidth).toBeGreaterThan(160);
          expect(metrics.frameHeight).toBeGreaterThan(200);
        }
      }
    }
    expect((await read(page)).state).toEqual(data.finalState);
  });
}

test('NEXT engravings: all ten kinds retain their proportions', async ({ page }, info) => {
  test.skip(!['desktop', 'phone', 'small'].includes(info.project.name));
  test.setTimeout(120_000);
  await launch(page, 'beam');
  const base = (await read(page)).state;
  for (const kind of kinds) {
    const state = {
      ...base,
      bars: base.bars.map(({ special: _, bountyAge: __, ...bar }) => {
        void _;
        void __;
        return bar;
      }),
      nextRow: {
        ...required(base.nextRow),
        bars: required(base.nextRow).bars.map((bar, i) =>
          i === 0 ? { ...bar, special: kind } : bar,
        ),
      },
    };
    await page.evaluate((s) => localStorage.setItem('prismline.save.v1', JSON.stringify(s)), state);
    await page.goto('/?seed=1');
    await idle(page);
    const after = await read(page);
    expect(after.previewGraphics.some((b) => b.texture.includes(kind))).toBe(true);
    await page.screenshot({
      path: `test-results/screenshots/${info.project.name}-glass-glyph-${kind}-next.png`,
      clip: after.strip,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test('Reduced Motion retains all ten special meanings and event order', async ({
  page,
  isMobile,
}, info) => {
  test.skip(!['desktop', 'phone'].includes(info.project.name));
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const kind of kinds) {
    const { data } = required(fixtures.find((f) => f.name === kind));
    await launch(page, kind);
    for (const step of kind === 'guardian' ? data.steps : data.steps.slice(0, 1)) {
      while (await page.locator('#encounter-close').isVisible())
        await page.locator('#encounter-close').click();
      if (step.command.type === 'SubmitMove')
        await drag(
          page,
          { blockId: step.command.blockId, targetX: step.command.targetX },
          isMobile,
        );
      else if (step.command.type === 'AdvanceRow') await page.locator('#advance').click();
      await idle(page);
      expect((await read(page)).events).toEqual(step.events);
    }
  }
});

test('Player Level and unlock base persist through loss, reload and Try again', async ({
  page,
  isMobile,
}, info) => {
  test.skip(!['desktop', 'phone', 'small'].includes(info.project.name));
  await launch(page, 'guardian-save-loss');
  await page.evaluate(() =>
    localStorage.setItem(
      'prismline.profile.v1',
      JSON.stringify({ lifetimeRows: 29, lastCounted: { runId: 'old', turnNumber: 0 } }),
    ),
  );
  await launch(page, 'guardian-save-loss');
  const { data } = required(fixtures.find((f) => f.name === 'guardian-save-loss'));
  for (const step of data.steps) {
    if (step.command.type === 'SubmitMove')
      await drag(page, { blockId: step.command.blockId, targetX: step.command.targetX }, isMobile);
    else if (step.command.type === 'AdvanceRow') await page.locator('#advance').click();
    await idle(page);
  }
  const level = await page.locator('#level').textContent();
  expect(Number(level)).toBeGreaterThanOrEqual(4);
  await expect(page.locator('#game-over')).toBeVisible();
  await page.goto('/?seed=1');
  await idle(page);
  await expect(page.locator('#level')).toHaveText(required(level));
  await page.locator('#retry').click();
  await idle(page);
  expect((await read(page)).state.unlockBaseRows).toBe(27);
  await expect(page.locator('#level')).toHaveText(required(level));
  await page.screenshot({
    path: `test-results/screenshots/${info.project.name}-glass-player-level-retry.png`,
  });
});
