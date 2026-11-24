import { createEngine } from '@prismline/game-engine';
import { test, expect, open, read, idle, drag } from './helpers';

test('OS reduced motion plays the canonical transcript and settles the complete board', async ({
  page,
  isMobile,
}, info) => {
  test.skip(
    !['desktop', 'mobile'].includes(info.project.name),
    'Reduced motion input matrix: mouse and touch.',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const before = (await read(page)).state;
  const expected = createEngine().submitMove(before, {
    type: 'SubmitMove',
    runId: before.runId,
    expectedTurn: before.turnNumber,
    blockId: 2,
    targetX: 4,
  });
  expect(expected.status).toBe('accepted');
  await page.locator('#settings').click();
  await expect(page.locator('#animation')).toHaveValue('reduced');
  await page.locator('#settings-close').click();
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  await idle(page);
  const after = await read(page);
  expect(after.state).toEqual(expected.state);
  expect(after.events).toEqual(expected.events);
  expect(after.presentation.sort((a, b) => a.id - b.id)).toEqual(
    after.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
  );
  expect(after.playbackMs).toBeGreaterThan(0);
});
