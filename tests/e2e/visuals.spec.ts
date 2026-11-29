import { createEngine } from '@prismline/game-engine';
import { BALANCE_VERSION, RULES_VERSION, type GameState } from '@prismline/game-contracts';
import { test, expect, open, read, idle, drag, shot, required } from './helpers';
import type { DebugWindow } from './helpers';
import type { Page } from '@playwright/test';

async function speed(page: Page, animation: string) {
  await page.locator('#settings').click();
  await page.locator('#animation').selectOption(animation);
  await page.locator('#settings-close').click();
}
async function restore(page: Page, state: GameState) {
  await page.evaluate((s) => localStorage.setItem('prismline.save.v1', JSON.stringify(s)), state);
  await page.reload();
  await idle(page);
}
function cascadeFixture() {
  const e = createEngine();
  for (let seed = 1; seed <= 60; seed++) {
    let state: GameState = required(
      e.newRun({
        type: 'NewRun',
        runId: 'visual-cascade',
        seed,
        rulesVersion: RULES_VERSION,
        balanceVersion: BALANCE_VERSION,
        unlockBaseRows: 0, // CR-004 WU1 stub until the UI profile lands (ADR-0020)
      }).state,
    );
    for (let turn = 0; turn < 35 && state.phase === 'READY'; turn++) {
      const moves = e.enumerateLegalMoves(state);
      for (const move of moves) {
        const result = e.submitMove(state, {
          type: 'SubmitMove',
          runId: state.runId,
          expectedTurn: state.turnNumber,
          ...move,
        });
        if (
          result.events.some(
            (event) => event.type === 'RowsCleared' && event.payload.waveIndex >= 2,
          )
        )
          return { state, move };
      }
      const move = moves[(turn + seed) % Math.max(1, moves.length)];
      state = required(
        move
          ? e.submitMove(state, {
              type: 'SubmitMove',
              runId: state.runId,
              expectedTurn: state.turnNumber,
              ...move,
            }).state
          : e.advanceRow(state, {
              type: 'AdvanceRow',
              runId: state.runId,
              expectedTurn: state.turnNumber,
            }).state,
      );
    }
  }
  throw Error('No cascade fixture found');
}

test('Gate 5 preferences, deterministic playback and interruption recovery', async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(150_000);
  await open(page);
  const initial = (await read(page)).state;
  const engine = createEngine();
  let expected = required(
    engine.newRun({
      type: 'NewRun',
      runId: initial.runId,
      seed: 1,
      rulesVersion: RULES_VERSION,
      balanceVersion: BALANCE_VERSION,
      unlockBaseRows: 0, // CR-004 WU1 stub until the UI profile lands (ADR-0020)
    }).state,
  );
  expect(initial).toEqual(expected);
  const replay = [];
  for (let i = 0; i < 3; i++) {
    const move =
      i === 0 ? { blockId: 2, targetX: 4 } : required(engine.enumerateLegalMoves(expected)[0]);
    const result = engine.submitMove(expected, {
      type: 'SubmitMove',
      runId: expected.runId,
      expectedTurn: expected.turnNumber,
      ...move,
    });
    expected = required(result.state);
    replay.push({ move, state: expected, events: result.events });
  }
  const results = [];
  for (const mode of ['normal', 'turbo']) {
    await restore(page, initial);
    await speed(page, mode);
    for (const turn of replay) {
      await drag(page, turn.move, isMobile);
      await idle(page);
      const data = await read(page);
      expect(data.state).toEqual(turn.state);
      expect(data.events).toEqual(turn.events);
    }
    results.push(
      await page.evaluate(() => ({
        state: (window as unknown as DebugWindow).__prismline?.getState(),
        save: localStorage.getItem('prismline.save.v1'),
        ms: (window as unknown as DebugWindow).__prismline?.lastPlaybackMs(),
        fps: (window as unknown as DebugWindow).__prismline?.fps(),
      })),
    );
  }
  expect(results[0]?.state).toEqual(results[1]?.state);
  expect(results[0]?.save).toBe(results[1]?.save);
  expect(required(results[1]?.ms)).toBeLessThan(required(results[0]?.ms));
  console.log(
    info.project.name,
    'normal/turbo metrics',
    JSON.stringify(results.map(({ ms, fps }) => ({ ms, fps }))),
  );
  const save = await page.evaluate(() => localStorage.getItem('prismline.save.v1'));
  await page.locator('#settings').click();
  await page.locator('#effects').selectOption('reduced');
  await page.locator('#volume').fill('0.3');
  await page.locator('#muted').check();
  await shot(page, info, 'settings-panel');
  await page.locator('#settings-close').click();
  await page.reload();
  await idle(page);
  await page.locator('#settings').click();
  await expect(page.locator('#animation')).toHaveValue('turbo');
  await expect(page.locator('#effects')).toHaveValue('reduced');
  await expect(page.locator('#muted')).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('prismline.save.v1'))).toBe(save);
  await page.locator('#settings-close').click();
  for (const interrupt of ['skip', 'resize', 'pause', 'visibility']) {
    await restore(page, initial);
    await speed(page, 'normal');
    await page.evaluate(() =>
      (window as unknown as DebugWindow).__prismline.captureAtStage('falling'),
    );
    await drag(page, { blockId: 2, targetX: 4 }, isMobile);
    await page.waitForFunction(() => (window as unknown as DebugWindow).__prismline.captureHeld());
    const final = (await read(page)).state;
    expect((await read(page)).busy, `busy immediately before ${interrupt}`).toBe(true);
    if (interrupt === 'skip') {
      const r = (await read(page)).board;
      await page.mouse.click(r.x + 10, r.y + 10);
    } else if (interrupt === 'resize') {
      const viewport = required(page.viewportSize());
      const boardWidth = (await read(page)).board.width;
      await page.setViewportSize({ width: viewport.width, height: viewport.height - 200 });
      await expect.poll(async () => (await read(page)).board.width).not.toBe(boardWidth);
    } else if (interrupt === 'pause') {
      await page.keyboard.press('p');
      await page.locator('#resume').click();
    } else {
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(page.locator('#pause-dialog')).toBeVisible();
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.locator('#resume').click();
    }
    await idle(page);
    const after = await read(page);
    expect(after.state).toEqual(final);
    expect(after.presentation.sort((a, b) => a.id - b.id)).toEqual(
      final.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
    );
    // Allow any cancelled stage continuation to attempt to resume, then recheck.
    await page.waitForTimeout(100);
    expect((await read(page)).presentation).toEqual(after.presentation);
  }
});

test('Gate 5 OS reduced motion and presentation evidence', async ({ page, isMobile }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.locator('#settings').click();
  await expect(page.locator('#animation')).toHaveValue('reduced');
  await page.locator('#animation').selectOption('normal');
  await page.locator('#settings-close').click();
  const data = await read(page);
  const view = required(page.viewportSize());
  for (const rect of [
    data.board,
    data.strip,
    required(await page.locator('.masthead').boundingBox()),
  ]) {
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(view.width + 1);
    expect(rect.y + rect.height).toBeLessThanOrEqual(view.height + 1);
  }
  console.log(info.project.name, 'board/viewport height', data.board.height / view.height);
  await shot(page, info, 'start');
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__prismline.captureAtStage('falling'),
  );
  const touch = await drag(page, { blockId: 2, targetX: 4 }, isMobile, false);
  await shot(page, info, 'dragging');
  if (touch) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
  } else await page.mouse.up();
  for (const stage of ['falling', 'clear', 'clear-burst', 'rising-row']) {
    await page.waitForFunction(
      () => (window as unknown as DebugWindow).__prismline?.captureHeld(),
      undefined,
      {
        polling: 5,
      },
    );
    await shot(page, info, stage);
    const next =
      stage === 'falling'
        ? 'clear'
        : stage === 'clear'
          ? 'clear-burst'
          : stage === 'clear-burst'
            ? 'rising-row'
            : null;
    await page.evaluate(
      (s) => (window as unknown as DebugWindow).__prismline.captureAtStage(s),
      next,
    );
  }
  await idle(page);
  const fixture = cascadeFixture();
  await restore(page, fixture.state);
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__prismline.captureAtStage('cascade'),
  );
  await drag(page, fixture.move, isMobile);
  await page.waitForFunction(
    () => (window as unknown as DebugWindow).__prismline?.captureHeld(),
    undefined,
    {
      polling: 5,
    },
  );
  await shot(page, info, 'cascade');
  await page.evaluate(() => (window as unknown as DebugWindow).__prismline.captureAtStage(null));
  await idle(page);
});

test('review viewports preserve baseline, board spacing and a centred composition', async ({
  page,
}, info) => {
  for (const view of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 1280, height: 620 },
  ]) {
    await page.setViewportSize(view);
    await open(page);
    const layout = await page.evaluate(() => {
      const box = (selector: string) => {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        if (!rect) throw Error(selector);
        return {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          bottom: rect.bottom,
        };
      };
      const baselines = [...document.querySelectorAll('.hud output')].map((node) => {
        const marker = document.createElement('span');
        marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        node.append(marker);
        const y = marker.getBoundingClientRect().y;
        marker.remove();
        return y;
      });
      return {
        column: box('.atelier'),
        hud: box('.hud'),
        board: box('#game-surface'),
        button: box('#pause'),
        baselines,
        scroll: document.documentElement.scrollWidth,
      };
    });
    // Score and best share a baseline; the level has its own emblem caption.
    expect(Math.abs((layout.baselines[0] ?? 0) - (layout.baselines[2] ?? 0))).toBeLessThan(0.1);
    expect(layout.scroll).toBeLessThanOrEqual(view.width);
    expect(layout.column.y).toBeGreaterThanOrEqual(0);
    expect(layout.column.bottom).toBeLessThanOrEqual(view.height + 1);
    expect(layout.column.x + layout.column.width / 2).toBeCloseTo(view.width / 2, 0);
    if (view.width < 1000) {
      expect(layout.board.y - layout.hud.bottom - 4).toBeGreaterThanOrEqual(10);
      expect(layout.board.y - layout.button.bottom - 4).toBeGreaterThanOrEqual(10);
      expect(Math.abs(layout.column.y - (view.height - layout.column.bottom))).toBeLessThan(2);
    } else expect(layout.board.y).toBeGreaterThan(layout.hud.bottom);
    await shot(page, info, `review-${view.width}x${view.height}`);
  }
});

test('level-up and game-over presentation evidence', async ({ page, isMobile }, info) => {
  await open(page);
  const initial = (await read(page)).state;
  const teaching = createEngine().submitMove(initial, {
    type: 'SubmitMove',
    runId: initial.runId,
    expectedTurn: initial.turnNumber,
    blockId: 2,
    targetX: 4,
  });
  const teachingPoints = teaching.events.reduce(
    (sum, event) => sum + (event.type === 'RowsCleared' ? event.payload.pointsAwarded : 0),
    0,
  );
  await restore(page, { ...initial, rowsClearedTotal: 9, score: teachingPoints * 9 });
  // Catch the real animation when LevelChanged is presented, before later stages finish.
  await page.locator('#level-banner').evaluate((node) => {
    const observer = new MutationObserver(() => {
      const animation = node.getAnimations().find((a) => a.playState === 'running');
      if (!animation) return;
      Reflect.set(
        window,
        '__levelBannerDuringPlayback',
        Reflect.get(window, '__prismline').isBusy(),
      );
      animation.pause();
      animation.currentTime = 600;
      observer.disconnect();
    });
    observer.observe(node, { childList: true });
  });
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  await page.waitForFunction(() => Reflect.get(window, '__levelBannerDuringPlayback') === true);
  await idle(page);
  expect((await read(page)).events.some((event) => event.type === 'LevelChanged')).toBe(true);
  await expect(page.locator('#level')).toHaveText('2');
  expect(
    await page.locator('#level-banner').evaluate((node) => {
      return (
        node.getAnimations().some((a) => a.playState === 'paused') &&
        Number(getComputedStyle(node).opacity) === 1 &&
        getComputedStyle(node).pointerEvents === 'none'
      );
    }),
  ).toBe(true);
  await shot(page, info, 'level-up');
  // Leave the captured banner visible: it must not intercept the next real drag.
  const levelTurn = await read(page);
  await drag(page, required(levelTurn.moves[0]), isMobile);
  expect((await read(page)).state.turnNumber).toBe(levelTurn.state.turnNumber + 1);
  await page
    .locator('#level-banner')
    .evaluate((node) => node.getAnimations().forEach((a) => a.cancel()));
  await idle(page);
  const engine = createEngine();
  let state = initial;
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
      await shot(page, info, 'danger');
      if (move) await drag(page, move, isMobile);
      else await page.locator('#advance').click();
      await idle(page);
      await expect(page.locator('#game-over')).toBeVisible();
      await expect(page.locator('#game-surface')).toHaveClass(/petrified/);
      await expect(page.locator('#loss-title')).toHaveText('TOP REACHED');
      await shot(page, info, 'game-over');
      return;
    }
    state = next;
  }
  throw Error('No game-over fixture found');
});
