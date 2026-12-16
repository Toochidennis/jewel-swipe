/** CR-005: rewarded second chance and Play-again break, with a simulated LinkSkool host. */
import gameOver from '@prismline/game-contracts/fixtures/state.game-over-sample.json' with { type: 'json' };
import type { Page } from '@playwright/test';
import { expect, idle, read, shot, test } from './helpers';

interface Host {
  log: { type: string; requestId?: string }[];
  reward: string;
  breakStatus: string;
  respond: boolean;
}
type HostWindow = Window & {
  __host: Host;
  PrismlineHost?: { receive(v: unknown): void };
};

async function boot(page: Page, options: { host?: boolean; save?: object } = {}) {
  await page.addInitScript(
    ({ host, save }) => {
      if (!sessionStorage.getItem('ads-seeded')) {
        localStorage.setItem('prismline.save.v1', JSON.stringify(save));
        sessionStorage.setItem('ads-seeded', 'yes');
      }
      if (!host) return;
      const w = window as unknown as HostWindow;
      w.__host = { log: [], reward: 'earned', breakStatus: 'shown', respond: true };
      const send = (v: unknown) => setTimeout(() => w.PrismlineHost?.receive(v), 50);
      (window as unknown as { GameHost: unknown }).GameHost = {
        postMessage(raw: string) {
          const m = JSON.parse(raw) as { type: string; requestId?: string };
          w.__host.log.push(m);
          if (m.type === 'rewarded.ready')
            send({
              version: 1,
              type: 'rewarded.capabilities',
              enabled: true,
              bridgeToken: 'token',
              placements: ['run_revive'],
              interstitialBreaks: true,
            });
          else if (m.type === 'rewarded.request' && w.__host.respond)
            send({ requestId: m.requestId, status: w.__host.reward });
          else if (m.type === 'interstitial.break.request' && w.__host.respond)
            send({
              version: 1,
              type: 'interstitial.break.result',
              requestId: m.requestId,
              status: w.__host.breakStatus,
            });
        },
      };
    },
    { host: options.host ?? true, save: options.save ?? gameOver.data },
  );
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await idle(page);
}
const host = (page: Page) => page.evaluate(() => (window as unknown as HostWindow).__host);
const setHost = (page: Page, patch: Partial<Host>) =>
  page.evaluate((p) => Object.assign((window as unknown as HostWindow).__host, p), patch);

test.beforeEach(({ page }, info) => {
  void page;
  test.skip(info.project.name === 'tablet', 'desktop and mobile cover the ad flows');
});

test('an earned second chance clears the top three rows and continues the run', async ({
  page,
}, info) => {
  await boot(page);
  const revive = page.locator('#revive');
  await expect(revive).toBeVisible();
  await expect(revive).toHaveText('Continue');
  await expect(page.getByRole('img', { name: 'Rewarded video' })).toBeVisible();
  await expect(page.locator('#game-over')).not.toContainText(/\bads?\b/i);
  await shot(page, info, 'ads-continue');
  await revive.click();
  await expect(page.locator('#game-over')).toBeHidden();
  await idle(page);
  const { state } = await read(page);
  expect(state).toMatchObject({ phase: 'READY', revived: true, score: 192 });
  expect(state.bars.every((b) => b.y >= 3)).toBe(true);
  expect((await host(page)).log.map((m) => m.type)).toContain('rewarded.ack');
  await shot(page, info, 'ads-revived');
});

test('a revived run that ends again offers no second chance', async ({ page }) => {
  await boot(page, { save: { ...gameOver.data, revived: true } });
  await expect(page.locator('#game-over')).toBeVisible();
  await expect(page.locator('#revive')).toBeHidden();
});

test('a cancelled video keeps the run over and Play again still works', async ({ page }) => {
  await boot(page);
  await setHost(page, { reward: 'cancelled' });
  await page.locator('#revive').click();
  await expect(page.locator('#status')).toHaveText('Collection not completed.');
  await expect(page.locator('#retry')).toBeEnabled();
  expect((await read(page)).state.phase).toBe('GAME_OVER');
});

test('Play again shows one break, then starts a new run', async ({ page }) => {
  await boot(page);
  await page.locator('#retry').click();
  await expect.poll(async () => (await read(page)).state.turnNumber).toBe(0);
  const breaks = (await host(page)).log.filter((m) => m.type === 'interstitial.break.request');
  expect(breaks).toHaveLength(1);
});

test('a pause-menu New game cancels a pending break', async ({ page }) => {
  await boot(page);
  await setHost(page, { respond: false });
  await page.locator('#retry').click();
  await expect(page.locator('#retry')).toBeDisabled();
  await expect(page.locator('#revive')).toBeHidden();
  await page.locator('#pause').click();
  await page.locator('#new-game').click();
  await page.locator('#restart').click();
  await idle(page);
  const started = (await read(page)).state.runId;
  const pending = (await host(page)).log.find((m) => m.type === 'interstitial.break.request');
  await page.evaluate(
    (id) =>
      (window as unknown as HostWindow).PrismlineHost?.receive({
        version: 1,
        type: 'interstitial.break.result',
        requestId: id,
        status: 'shown',
      }),
    pending?.requestId,
  );
  await page.waitForTimeout(300);
  expect((await read(page)).state.runId).toBe(started);
});

test('without the app host there is no second chance and Play again is immediate', async ({
  page,
}) => {
  await boot(page, { host: false });
  await expect(page.locator('#game-over')).toBeVisible();
  await expect(page.locator('#revive')).toBeHidden();
  await page.locator('#retry').click();
  await expect.poll(async () => (await read(page)).state.turnNumber).toBe(0);
});
