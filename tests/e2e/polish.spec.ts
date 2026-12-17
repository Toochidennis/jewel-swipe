import { newRunProfile } from './helpers';
import { createEngine } from '@prismline/game-engine';
import { BALANCE_VERSION, RULES_VERSION, type GameState } from '@prismline/game-contracts';
import type { Page } from '@playwright/test';
import { test, expect, open, read, drag, idle, required, shot, seedPlayerProfile } from './helpers';

const engine = createEngine();
async function restore(page: Page, state: GameState) {
  await page.evaluate((s) => localStorage.setItem('prismline.save.v1', JSON.stringify(s)), state);
  await page.reload();
  await idle(page);
}
async function matchesEngine(page: Page) {
  await idle(page);
  const data = await read(page);
  expect(data.presentation.sort((a, b) => a.id - b.id)).toEqual(
    data.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
  );
  const lifetimeRows = await page.evaluate(() =>
    Number(
      JSON.parse(localStorage.getItem('prismline.profile.v1') ?? '{"lifetimeRows":0}').lifetimeRows,
    ),
  );
  await expect(page.locator('#level')).toHaveText(String(1 + Math.floor(lifetimeRows / 10)));
  await expect(page.locator('#score')).toHaveText(data.state.score.toLocaleString());
  expect(await page.locator('#level-progress').evaluate((n: HTMLProgressElement) => n.value)).toBe(
    lifetimeRows % 10,
  );
}

test('saved level initializes silently; progress waits for playback; pause settles the level banner', async ({
  page,
  isMobile,
}, info) => {
  await open(page);
  const initial = (await read(page)).state;
  await seedPlayerProfile(page, 19);
  await restore(page, { ...initial, level: 2, rowsClearedTotal: 19, score: 152 });
  await expect(page.locator('#level')).toHaveText('2');
  expect(await page.locator('#level-banner').evaluate((n) => n.getAnimations().length)).toBe(0);
  await page.evaluate(() => Reflect.get(window, '__prismline').captureAtStage('falling'));
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  await page.waitForFunction(() => Reflect.get(window, '__prismline').captureHeld());
  expect((await read(page)).state.level).toBe(3);
  await expect(page.locator('#level')).toHaveText('2');
  expect(await page.locator('#level-progress').evaluate((n: HTMLProgressElement) => n.value)).toBe(
    9,
  );
  await page.evaluate(() => Reflect.get(window, '__prismline').captureAtStage(null));
  await page.waitForFunction(() =>
    document
      .querySelector('#level-banner')
      ?.getAnimations()
      .some((a) => a.playState === 'running'),
  );
  await shot(page, info, 'polish-level-banner');
  await page.locator('#pause').click();
  await expect(page.locator('#pause-dialog')).toBeVisible();
  await page.locator('#resume').click();
  await matchesEngine(page);
  expect(await page.locator('#level-banner').evaluate((n) => n.getAnimations().length)).toBe(0);
  await page.reload();
  await idle(page);
  expect(await page.locator('#level-banner').evaluate((n) => n.getAnimations().length)).toBe(0);
});

test('multi-wave turn shows exactly one summed popup with a bright hold above the cleared row', async ({
  page,
  isMobile,
}, info) => {
  await open(page);
  // Search only real engine states; record the seed and moves for reproduction.
  let fixture:
    | {
        state: GameState;
        move: { blockId: number; targetX: number };
        seed: number;
        path: unknown[];
      }
    | undefined;
  search: for (let seed = 1; seed <= 60; seed++) {
    let state = required(
      engine.newRun({
        type: 'NewRun',
        runId: 'polish-cascade',
        seed,
        rulesVersion: RULES_VERSION,
        balanceVersion: BALANCE_VERSION,
        ...newRunProfile(),
      }).state,
    );
    const path = [];
    for (let turn = 0; turn < 35 && state.phase === 'READY'; turn++) {
      const moves = engine.enumerateLegalMoves(state);
      for (const move of moves) {
        const result = engine.submitMove(state, {
          type: 'SubmitMove',
          runId: state.runId,
          expectedTurn: state.turnNumber,
          ...move,
        });
        if (result.events.filter((e) => e.type === 'RowsCleared').length > 1) {
          fixture = { state, move, seed, path: [...path, move] };
          break search;
        }
      }
      const move = moves[(turn + seed) % Math.max(1, moves.length)];
      path.push(move ?? 'advance');
      state = required(
        (move
          ? engine.submitMove(state, {
              type: 'SubmitMove',
              runId: state.runId,
              expectedTurn: state.turnNumber,
              ...move,
            })
          : engine.advanceRow(state, {
              type: 'AdvanceRow',
              runId: state.runId,
              expectedTurn: state.turnNumber,
            })
        ).state,
      );
    }
  }
  const found = required(fixture);
  console.log('cascade reproduction', JSON.stringify({ seed: found.seed, moves: found.path }));
  await restore(page, found.state);
  await page.evaluate(() => {
    Reflect.get(window, '__prismline').captureAtStage('clear-burst');
    const node = document.querySelector('#reward');
    if (!node) throw Error('Missing reward');
    new MutationObserver(() => {
      for (const a of node.getAnimations()) {
        a.pause();
        a.currentTime = 400;
      }
    }).observe(node, { childList: true });
  });
  await drag(page, found.move, isMobile);
  await page.waitForFunction(() => Reflect.get(window, '__prismline').captureHeld());
  const clears = (await read(page)).events.filter((e) => e.type === 'RowsCleared');
  expect(clears.length).toBeGreaterThan(1);
  await expect(page.locator('#reward')).toHaveText(
    '+' + clears.reduce((n, e) => n + e.payload.pointsAwarded, 0).toLocaleString(),
  );
  const hold = await page.locator('#reward').evaluate((n) => {
    const a = n.getAnimations()[0];
    if (!a) throw Error('Missing reward animation');
    a.pause();
    a.currentTime = 400;
    return { opacity: getComputedStyle(n).opacity, bottom: n.getBoundingClientRect().bottom };
  });
  expect(Number(hold.opacity)).toBe(1);
  const board = (await read(page)).board;
  const row = required(clears[0]?.payload.rowIndices[0]);
  expect(hold.bottom).toBeLessThanOrEqual(board.y + (row * board.width) / 8);
  const text = await page.locator('#reward').evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });
  for (const bar of (await read(page)).presentation) {
    const length = required(found.state.bars.find((b) => b.id === bar.id)).length;
    const cell = board.width / 8;
    const left = board.x + bar.x * cell,
      top = board.y + bar.y * cell;
    expect(
      text.right <= left ||
        text.left >= left + length * cell ||
        text.bottom <= top ||
        text.top >= top + cell,
      `popup overlaps displayed bar ${bar.id}`,
    ).toBe(true);
  }
  await shot(page, info, 'polish-popup-hold');
  await page.evaluate(() => Reflect.get(window, '__prismline').captureAtStage(null));
  await idle(page);
  await expect(page.locator('#reward')).toHaveAttribute('data-popups', '1');
});

test('pause during petrify settles to engine state; Try again and New game return focus to the board', async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(120_000);
  await open(page);
  let state = (await read(page)).state;
  for (let i = 0; i < 150; i++) {
    const move = engine.enumerateLegalMoves(state)[0];
    const result = move
      ? engine.submitMove(state, {
          type: 'SubmitMove',
          runId: state.runId,
          expectedTurn: state.turnNumber,
          ...move,
        })
      : engine.advanceRow(state, {
          type: 'AdvanceRow',
          runId: state.runId,
          expectedTurn: state.turnNumber,
        });
    const next = required(result.state);
    if (next.phase === 'GAME_OVER') {
      await restore(page, state);
      await page.evaluate(() => Reflect.get(window, '__prismline').captureAtStage('game-over'));
      if (move) await drag(page, move, isMobile);
      else await page.locator('#advance').click();
      await page.waitForFunction(() => Reflect.get(window, '__prismline').captureHeld());
      await shot(page, info, 'polish-petrify');
      await page.locator('#pause').click();
      await page.locator('#resume').click();
      await matchesEngine(page);
      await expect(page.locator('#game-surface')).toHaveClass(/petrified/);
      await page.locator('#retry').click();
      await expect(page.locator('#game-surface')).toBeFocused();
      await page.locator('#pause').click();
      await page.locator('#new-game').click();
      await page.locator('#restart').click();
      await expect(page.locator('#game-surface')).toBeFocused();
      return;
    }
    state = next;
  }
  throw Error('No loss fixture found');
});

test('music source stops on hidden tab and resumes only after Resume', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const active = new Set<AudioBufferSourceNode>();
    Reflect.set(window, '__musicSources', active);
    const original = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () {
      const source = original.call(this);
      const start = source.start.bind(source),
        stop = source.stop.bind(source);
      source.start = (...args) => {
        if (source.loop) active.add(source);
        start(...args);
      };
      source.stop = (...args) => {
        active.delete(source);
        stop(...args);
      };
      return source;
    };
  });
  await open(page);
  const sources = () => page.evaluate(() => Reflect.get(window, '__musicSources').size);
  await page.locator('#game-surface').click({ position: { x: 10, y: 10 } });
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          sources: Reflect.get(window, '__musicSources').size,
          audio: Reflect.get(window, '__prismline').audioStatus(),
        })),
      { timeout: 5000, intervals: [25, 50, 100] },
    )
    .toMatchObject({ sources: 1, audio: { musicReady: true, musicPlaying: true } });
  expect(
    await page.evaluate(() => Reflect.get(window, '__prismline').audioStatus().musicPreparationMs),
  ).toBeLessThan(2000);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(sources).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await sources()).toBe(0);
  await page.locator('#resume').click();
  await expect.poll(sources).toBe(1);
});

test('HUD controls remain usable at 320 and 350 pixels', async ({ page }, info) => {
  for (const width of [320, 350]) {
    await page.setViewportSize({ width, height: 568 });
    await open(page);
    for (const selector of ['#pause', '#settings']) {
      const box = required(await page.locator(selector).boundingBox());
      expect(box.width).toBeGreaterThanOrEqual(40);
      expect(box.height).toBeGreaterThanOrEqual(40);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect((await read(page)).strip.y + (await read(page)).strip.height).toBeLessThanOrEqual(568);
    await shot(page, info, `polish-hud-${width}`);
  }
});
