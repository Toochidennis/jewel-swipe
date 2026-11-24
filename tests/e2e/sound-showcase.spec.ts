import { test, expect, open, shot, idle, drag, read, tapBar, required } from './helpers';
import type { DebugWindow } from './helpers';

test('audio waits for a gesture, respects mute; teaching turn stage timings', async ({
  page,
  isMobile,
}, info) => {
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    const counts = { created: 0, resumed: 0 };
    Object.assign(window, { __audioCounts: counts });
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        counts.created++;
      }
      override resume() {
        counts.resumed++;
        return super.resume();
      }
    };
  });
  await open(page);
  expect(await page.evaluate(() => Reflect.get(window, '__audioCounts'))).toEqual({
    created: 0,
    resumed: 0,
  });
  const initial = await page.evaluate(() =>
    (window as unknown as DebugWindow).__prismline.getState(),
  );
  const metrics = [];
  for (const animation of ['normal', 'turbo']) {
    await page.evaluate(
      ({ state, animation }) => {
        localStorage.setItem('prismline.save.v1', JSON.stringify(state));
        localStorage.setItem(
          'prismline.prefs.v1',
          JSON.stringify({ animation, effects: 'full', sound: { volume: 0.5, muted: false } }),
        );
      },
      { state: initial, animation },
    );
    await page.reload();
    await idle(page);
    await drag(page, { blockId: 2, targetX: 4 }, isMobile);
    await idle(page);
    metrics.push(
      await page.evaluate(() => {
        const h = Reflect.get(window, '__prismline');
        return {
          ms: h.lastPlaybackMs(),
          stages: h.lastPlaybackStages(),
          state: h.getState(),
          save: localStorage.getItem('prismline.save.v1'),
        };
      }),
    );
  }
  expect(metrics[0]?.state).toEqual(metrics[1]?.state);
  expect(metrics[0]?.save).toBe(metrics[1]?.save);
  console.log(
    info.project.name,
    'TEACHING TURN',
    JSON.stringify(metrics.map(({ ms, stages }) => ({ ms, stages }))),
  );
  expect(
    await page.evaluate(() => Reflect.get(window, '__prismline').audioStatus().cuesPlayed),
  ).toBeGreaterThan(0);
  await page.locator('#settings').click();
  await page.locator('#muted').check();
  await page.locator('#settings-close').click();
  const before = await page.evaluate(
    () => Reflect.get(window, '__prismline').audioStatus().cuesPlayed,
  );
  const bar = (await read(page)).state.bars[0];
  if (!bar) throw Error('Expected a selectable jewel');
  await tapBar(page, bar.id, isMobile);
  expect(
    await page.evaluate(() => Reflect.get(window, '__prismline').audioStatus().cuesPlayed),
  ).toBe(before);
  const resumes = await page.evaluate(() => Reflect.get(window, '__audioCounts').resumed);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#pause-dialog')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => Reflect.get(window, '__audioCounts').resumed)).toBe(resumes);
  expect(await page.evaluate(() => Reflect.get(window, '__prismline').audioStatus().unlocked)).toBe(
    false,
  );
});

test('isolated special showcase plays every concept without changing the game save', async ({
  page,
}, info) => {
  await open(page);
  const save = await page.evaluate(() => localStorage.getItem('prismline.save.v1'));
  await page.goto('/showcase.html');
  await expect(page.getByText('Concept preview \u2014 not in gameplay')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(6);
  await page.waitForFunction(() => Reflect.get(window, '__showcase')?.ready());
  if (!info.project.use.isMobile) {
    for (const height of [800, 620]) {
      await page.setViewportSize({ width: 1280, height });
      const gallery = required(await page.locator('.concept-gallery').boundingBox());
      expect(gallery.x + gallery.width / 2).toBeCloseTo(640, 0);
      for (const card of await page.locator('.concept-card').all()) {
        const box = required(await card.boundingBox());
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        const canvas = required(await card.locator('canvas').boundingBox());
        expect(canvas.height).toBeGreaterThan(100);
      }
      await shot(page, info, `showcase-grid-1280x${height}`);
    }
  }
  for (const name of ['spark', 'nova', 'beam', 'magnet', 'echo', 'guardian']) {
    await page.locator(`[data-effect="${name}"]`).scrollIntoViewIfNeeded();
    await page.evaluate((name) => {
      Reflect.get(window, '__showcase').capture(name);
      Reflect.set(window, '__effectDone', false);
      void Reflect.get(window, '__showcase')
        .play(name)
        .then(() => Reflect.set(window, '__effectDone', true));
    }, name);
    await page.waitForFunction((name) => Reflect.get(window, '__showcase').held(name), name);
    await shot(page, info, `showcase-${name}`);
    await page.evaluate((name) => Reflect.get(window, '__showcase').resume(name), name);
    await page.waitForFunction(() => Reflect.get(window, '__effectDone'));
  }
  await page.getByRole('button', { name: 'Play all', exact: true }).click();
  await page.waitForFunction(() => !Reflect.get(window, '__showcase').busy());
  expect(await page.evaluate(() => localStorage.getItem('prismline.save.v1'))).toBe(save);
});
