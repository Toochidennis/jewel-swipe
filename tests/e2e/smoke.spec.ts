import { expect, test } from '@playwright/test';

// Proves the browser pipeline: the real app loads, renders a canvas, and logs no errors.
test('the app loads in Chromium with a canvas and no console or request errors', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: `test-results/screenshots/smoke-${info.project.name}.png` });
  expect(errors).toEqual([]);
});
