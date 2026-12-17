import { createEngine } from '@prismline/game-engine';
import { test, expect, open, read, drag, required, shot, idle } from './helpers';

test('cosmic phone composition and full-height selection lane', async ({
  page,
  isMobile,
}, info) => {
  await open(page);
  const data = await read(page);
  if (['mobile', 'phone'].includes(info.project.name))
    expect(data.board.width / required(page.viewportSize()).width).toBeGreaterThanOrEqual(0.94);
  expect(data.strip.y - data.board.y - data.board.height).toBeLessThanOrEqual(4);
  expect(data.strip.height / (data.board.width / 8)).toBeLessThanOrEqual(0.4);
  await expect(page.locator('#level-progress')).toHaveAttribute('max', '10');
  await shot(page, info, 'start');
  const touch = await drag(page, { blockId: 2, targetX: 4 }, isMobile, false);
  await expect(page.locator('#game-surface')).toHaveAttribute('data-lane', 'true');
  await shot(page, info, 'dragging-lane');
  if (touch) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
  } else await page.mouse.up();
  await idle(page);
  await expect(page.locator('#game-surface')).toHaveAttribute('data-lane', 'false');
  await expect(page.locator('#reward')).toHaveAttribute('data-popups', '1');
  const result = await read(page);
  expect(await page.locator('#reward').textContent()).toBe(
    '+' +
      result.events
        .reduce((sum, e) => sum + (e.type === 'RowsCleared' ? e.payload.pointsAwarded : 0), 0)
        .toLocaleString(),
  );
  console.log(
    info.project.name,
    'single-clear',
    result.playbackMs,
    await page.evaluate(() => Reflect.get(window, '__prismline').lastPlaybackStages()),
  );
  const engine = createEngine();
  const move = required(
    result.moves.find(
      (move) =>
        !engine
          .submitMove(result.state, {
            type: 'SubmitMove',
            runId: result.state.runId,
            expectedTurn: result.state.turnNumber,
            ...move,
          })
          .events.some((e) => e.type === 'RowsCleared'),
    ),
  );
  await drag(page, move, isMobile);
  await idle(page);
  console.log(info.project.name, 'no-clear', (await read(page)).playbackMs);
});

test('music waits for a gesture and has an independent persisted volume', async ({ page }) => {
  // A busy renderer may offer no idle time. Music must still become ready promptly.
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  await open(page);
  const audio = () => page.evaluate(() => Reflect.get(window, '__prismline').audioStatus());
  expect((await audio()).musicPlaying).toBe(false);
  await page.locator('#game-surface').click({ position: { x: 12, y: 12 } });
  await expect.poll(audio, { timeout: 5000, intervals: [25, 50, 100] }).toMatchObject({
    musicReady: true,
    musicPlaying: true,
  });
  const ready = await audio();
  expect(ready.musicPreparationMs).toBeLessThan(2000);
  console.log('music readiness', ready);
  await page.locator('#settings').click();
  expect((await audio()).musicPlaying).toBe(false);
  await page.locator('#music-volume').fill('0');
  await page.locator('#settings-close').click();
  await page.locator('#game-surface').click({ position: { x: 12, y: 12 } });
  expect((await audio()).musicPlaying).toBe(false);
  const prefs = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('prismline.prefs.v1') ?? '{}'),
  );
  expect(prefs.music.volume).toBe(0);
  expect(prefs.sound.volume).toBe(0.5);
  await page.locator('#settings').click();
  await page.locator('#music-volume').fill('0.3');
  await page.locator('#music-muted').check();
  await page.locator('#settings-close').click();
  await page.reload();
  await idle(page);
  await page.locator('#settings').click();
  await expect(page.locator('#music-volume')).toHaveValue('0.3');
  await expect(page.locator('#music-muted')).toBeChecked();
});
