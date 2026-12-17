import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import type { ReplayData } from '@prismline/game-contracts';
import { test, expect, idle, drag, read, required, type DebugWindow } from './helpers';

const require = createRequire(import.meta.url);
const kinds = [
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
test('special effects meet B9 without framebuffer readback', async ({ page, isMobile }, info) => {
  test.skip(!['desktop', 'phone', 'small'].includes(info.project.name));
  test.setTimeout(180_000);
  const results: { kind: string; fps: number; maxFrameMs: number; turnMs: number }[] = [];
  for (const kind of kinds) {
    const { data } = JSON.parse(
      readFileSync(
        require.resolve(`@prismline/game-contracts/fixtures/replay.cr004-${kind}.json`),
        'utf8',
      ),
    ) as { data: ReplayData };
    await page.goto(`/?seed=1&replay=${kind}`);
    await idle(page);
    while (await page.locator('#encounter-close').isVisible())
      await page.locator('#encounter-close').click();
    if (info.project.name === 'desktop') {
      const initial = await read(page),
        bar = required((await read(page)).state.bars.find((b) => b.special === kind));
      const cell = initial.board.width / 8;
      await page.screenshot({
        path: `test-results/screenshots/desktop-glass-glyph-${kind}.png`,
        clip: { ...initial.board, height: (initial.board.height * 832) / 800 },
      });
      await page.screenshot({
        path: `test-results/screenshots/desktop-glass-glyph-${kind}-crop.png`,
        clip: {
          x: initial.board.x + bar.x * cell,
          y: initial.board.y + bar.y * cell,
          width: bar.length * cell,
          height: cell,
        },
      });
    }
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await page.evaluate(() => {
      const deltas: number[] = [];
      Reflect.set(window, '__liveCadence', deltas);
      Reflect.set(window, '__liveMeasure', true);
      let last: number | undefined;
      const tick = (now: number) => {
        if (!Reflect.get(window, '__liveMeasure')) return;
        if ((window as unknown as DebugWindow).__prismline.isBusy()) {
          if (last !== undefined) deltas.push(now - last);
          last = now;
        } else last = undefined;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const step = required(data.steps[0]);
    if (step.command.type !== 'SubmitMove') throw Error('Expected move fixture');
    await drag(page, { blockId: step.command.blockId, targetX: step.command.targetX }, isMobile);
    await idle(page);
    expect((await read(page)).events).toEqual(step.events);
    const timing = await page.evaluate(() => {
      Reflect.set(window, '__liveMeasure', false);
      const deltas = Reflect.get(window, '__liveCadence') as number[];
      return {
        fps: (1000 * deltas.length) / deltas.reduce((a, b) => a + b, 0),
        maxFrameMs: Math.max(...deltas),
        turnMs: (window as unknown as DebugWindow).__prismline.lastPlaybackMs(),
      };
    });
    results.push({ kind, ...timing });
    if (kind === 'guardian')
      await page.screenshot({
        path: `test-results/screenshots/${info.project.name}-glass-guardian-charged.png`,
        clip: (await read(page)).board,
      });
  }
  await writeFile(
    `test-results/screenshots/${info.project.name}-special-live-performance.json`,
    JSON.stringify(results, null, 2),
  );
  for (const result of results)
    expect(result.fps, `${result.kind} live fps`).toBeGreaterThanOrEqual(55);
});
