import { test, expect, open, tapBar, required, shot } from './helpers';

test('360x740 column is vertically balanced with visible tap controls', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Additional mobile review viewport.');
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  const column = required(await page.locator('.atelier').boundingBox());
  const bottomSpace = 740 - column.y - column.height;
  expect(column.y).toBeGreaterThanOrEqual(0);
  expect(Math.abs(column.y - bottomSpace)).toBeLessThanOrEqual(2);
  expect(bottomSpace).toBeGreaterThanOrEqual(0);
  await tapBar(page, 2, true);
  const controls = required(await page.locator('#selection-controls').boundingBox());
  expect(controls.y + controls.height).toBeLessThanOrEqual(740);
  await shot(page, info, '360x740-balance');
});
