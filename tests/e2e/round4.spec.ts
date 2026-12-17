import { test, expect, open, read, required, shot } from './helpers';

test('preview navigation is confined to Settings; header has breathing room', async ({
  page,
}, info) => {
  await open(page);
  const link = page.locator('a[href="/showcase.html"]');
  await expect(link).toBeHidden();
  await expect(page.locator('#settings-dialog a[href="/showcase.html"]')).toHaveCount(1);
  const pause = required(await page.locator('#pause').boundingBox());
  const hud = required(await page.locator('.hud').boundingBox());
  expect(pause.y).toBeGreaterThanOrEqual(hud.y);
  expect(pause.y + pause.height).toBeLessThanOrEqual(hud.y + hud.height);
  const { strip } = await read(page);
  expect(strip.y + strip.height).toBeLessThanOrEqual(required(page.viewportSize()).height);
  await shot(page, info, 'round4-header');
  await page.locator('#settings').click();
  await expect(link).toBeVisible();
  await shot(page, info, 'round4-settings');
  await link.click();
  await expect(page).toHaveURL(/showcase\.html$/);
});

test('phone showcase uses full-width DPR canvases and renders every effect', async ({
  page,
}, info) => {
  test.skip(!['mobile', 'small'].includes(info.project.name), 'Phone layout regression');
  await page.goto('/showcase.html');
  await page.waitForFunction(() => Reflect.get(window, '__showcase')?.ready());
  const viewport = required(page.viewportSize());
  expect(await page.evaluate(() => innerWidth)).toBe(viewport.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  for (const name of ['spark', 'nova', 'beam', 'magnet', 'echo', 'guardian']) {
    const card = page.locator('.concept-card').filter({ has: page.locator(`#stage-${name}`) });
    await card.scrollIntoViewIfNeeded();
    const box = required(await card.boundingBox());
    expect(box.x).toBeCloseTo(16, 0);
    expect(box.width).toBeCloseTo(viewport.width - 32, 0);
    const canvas = card.locator('canvas');
    const stage = required(await card.locator('.concept-stage').boundingBox());
    const pixels = await canvas.evaluate((node: HTMLCanvasElement) => ({
      width: node.width,
      height: node.height,
      dpr: devicePixelRatio,
    }));
    expect(Math.abs(pixels.width - stage.width * pixels.dpr)).toBeLessThanOrEqual(1);
    expect(Math.abs(pixels.height - stage.height * pixels.dpr)).toBeLessThanOrEqual(1);
    const resting = await canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL());
    await page.evaluate((name) => Reflect.get(window, '__showcase').capture(name), name);
    await card.getByRole('button').tap();
    await page.waitForFunction((name) => Reflect.get(window, '__showcase').held(name), name);
    expect(await canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL())).not.toBe(resting);
    // A changed bitmap alone could still be blank. Check for bright jewel/effect pixels.
    expect(
      await canvas.evaluate((node: HTMLCanvasElement) => {
        const context = node.getContext('2d');
        if (!context) throw Error('Expected a 2D effect canvas');
        const { data } = context.getImageData(0, 0, node.width, node.height);
        let bright = 0;
        for (let i = 0; i < data.length; i += 4)
          if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > 150) bright++;
        return bright;
      }),
    ).toBeGreaterThan(100);
    await shot(page, info, `round4-${name}`);
    await page.evaluate((name) => Reflect.get(window, '__showcase').resume(name), name);
    await page.waitForFunction(() => !Reflect.get(window, '__showcase').busy());
  }
});
