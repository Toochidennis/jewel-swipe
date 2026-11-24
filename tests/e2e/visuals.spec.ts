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
  const results = [];
  for (const mode of ['normal', 'turbo']) {
    await restore(page, initial);
    await speed(page, mode);
    for (let i = 0; i < 3; i++) {
      const data = await read(page);
      await drag(page, i === 0 ? { blockId: 2, targetX: 4 } : required(data.moves[0]), isMobile);
      await idle(page);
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
    await drag(page, { blockId: 2, targetX: 4 }, isMobile);
    const final = (await read(page)).state;
    if (interrupt === 'skip') {
      const r = (await read(page)).board;
      await page.mouse.click(r.x + 10, r.y + 10);
    } else if (interrupt === 'resize') {
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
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
  for (const stage of ['falling', 'clear', 'rising-row']) {
    await page.waitForFunction(
      () => (window as unknown as DebugWindow).__prismline?.captureHeld(),
      undefined,
      {
        polling: 5,
      },
    );
    await shot(page, info, stage);
    const next = stage === 'falling' ? 'clear' : stage === 'clear' ? 'rising-row' : null;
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
