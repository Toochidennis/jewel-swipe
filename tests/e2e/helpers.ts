/// <reference lib="dom" />
import { expect, test as base, type Page, type TestInfo } from '@playwright/test';
import type { GameEvent, GameState, LegalMove, RowDefinition } from '@prismline/game-contracts';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Hooks {
  getState(): GameState;
  getLegalMoves(): LegalMove[];
  isBusy(): boolean;
  getEvents(): GameEvent[];
  getDisplayedPreview(): RowDefinition | null;
  getPreviewGraphics(): { x: number; y: number; texture: string; width: number; height: number }[];
  captureAtStage(stage: string | null): void;
  captureHeld(): boolean;
  lastPlaybackMs(): number;
  fps(): number;
  playbackStage(): string;
  getPresentation(): { id: number; x: number; y: number }[];
  getSelection(): { blockId: number; x: number } | null;
  isPaused(): boolean;
  getTopRowMarkers(): number[];
  boardRect(): Rect;
  previewRect(): Rect;
}
export interface DebugWindow extends Window {
  __prismline: Hooks;
}
export const test = base.extend<{ cleanBrowser: undefined }>({
  cleanBrowser: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (
          message.type() === 'error' &&
          !/GL Driver Message.*GPU stall due to ReadPixels/s.test(message.text())
        )
          errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('requestfailed', (request) => {
        // Explicit reload tests cancel in-flight module/font requests by design.
        if (request.failure()?.errorText !== 'net::ERR_ABORTED')
          errors.push(`${request.url()}: ${request.failure()?.errorText}`);
      });
      page.on('response', (response) => {
        if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`);
      });
      await page.addInitScript(() => {
        if (!sessionStorage.getItem('e2e-initialized')) {
          localStorage.clear();
          sessionStorage.setItem('e2e-initialized', 'yes');
        }
      });
      await use(undefined);
      expect(errors, 'console/page/network errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };
/** Isolated engine fixtures default to a fresh profile; callers may seed lifetime progress. */
export const newRunProfile = (lifetimeRows = 0) => ({ unlockBaseRows: Math.min(lifetimeRows, 27) });
export async function seedPlayerProfile(page: Page, lifetimeRows: number) {
  await page.evaluate(
    (rows) =>
      localStorage.setItem(
        'prismline.profile.v1',
        JSON.stringify({
          lifetimeRows: rows,
          lastCounted: { runId: 'fixture-profile', turnNumber: 0 },
        }),
      ),
    lifetimeRows,
  );
}
export async function open(page: Page) {
  await page.goto('/?seed=1');
  await expect(page.locator('canvas')).toBeVisible();
  await idle(page);
  await expect.poll(async () => (await read(page)).presentation.length).toBeGreaterThan(0);
}
export async function read(page: Page) {
  return page.evaluate(() => {
    const h = (window as unknown as DebugWindow).__prismline;
    return {
      playbackMs: h.lastPlaybackMs(),
      fps: h.fps(),
      stage: h.playbackStage(),
      state: h.getState(),
      moves: h.getLegalMoves(),
      busy: h.isBusy(),
      events: h.getEvents(),
      preview: h.getDisplayedPreview(),
      previewGraphics: h.getPreviewGraphics(),
      presentation: h.getPresentation(),
      selected: h.getSelection(),
      paused: h.isPaused(),
      marked: h.getTopRowMarkers(),
      board: h.boardRect(),
      strip: h.previewRect(),
    };
  });
}
export async function idle(page: Page) {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const h = (window as unknown as DebugWindow).__prismline;
          return (
            !!h &&
            !h.isBusy() &&
            h.getPresentation().length === h.getState().bars.length &&
            (() => {
              const drawn = h.getDisplayedPreview(),
                expected = h.getState().nextRow;
              return (
                (!drawn && !expected) ||
                (!!drawn &&
                  !!expected &&
                  drawn.previewId === expected.previewId &&
                  drawn.bars.length === expected.bars.length &&
                  drawn.bars.every((bar, index) => {
                    const e = expected.bars[index];
                    return e?.x === bar.x && e.length === bar.length && e.styleId === bar.styleId;
                  }))
              );
            })()
          );
        }),
      {
        timeout: 15_000,
        intervals: [25, 50, 100],
      },
    )
    .toBe(true);
}
export async function drag(
  page: Page,
  move: LegalMove,
  touch: boolean,
  release = true,
  extra = 0,
  returnToStart = false,
  verticalCells = 0,
) {
  const data = await read(page);
  const bar = required(data.state.bars.find((item) => item.id === move.blockId));
  const cell = data.board.width / 8;
  const from = { x: data.board.x + (bar.x + 0.5) * cell, y: data.board.y + (bar.y + 0.5) * cell };
  const to = {
    x: data.board.x + (move.targetX + 0.5 + extra) * cell,
    y: from.y + verticalCells * cell,
  };
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 },
        ],
      });
    }
    if (returnToStart)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [from] });
    if (release) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (release) await cdp.detach();
    else return cdp;
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    if (returnToStart) await page.mouse.move(from.x, from.y, { steps: 8 });
    if (release) await page.mouse.up();
  }
  return undefined;
}
export async function tapBar(page: Page, id: number, touch: boolean) {
  const data = await read(page);
  const bar = required(data.state.bars.find((item) => item.id === id));
  const x = data.board.x + ((bar.x + 0.5) * data.board.width) / 8;
  const y = data.board.y + ((bar.y + 0.5) * data.board.width) / 8;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}
export async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: `test-results/screenshots/${info.project.name}-${name}.png` });
}

export function required<T>(value: T | null | undefined): T {
  if (value === undefined || value === null) throw new Error('Required test value missing');
  return value;
}

export async function tabTo(page: Page, selector: string) {
  for (let i = 0; i < 12; i++) {
    if (await page.locator(selector).evaluate((element) => element === document.activeElement))
      break;
    await page.keyboard.press('Tab');
  }
  await expect(page.locator(selector)).toBeFocused();
}
