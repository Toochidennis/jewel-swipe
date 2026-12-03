import { newRunProfile } from './helpers';
import { createEngine } from '@prismline/game-engine';
import { BALANCE_VERSION, RULES_VERSION } from '@prismline/game-contracts';
import { test, expect, open, read, idle, drag, tapBar, shot, required, tabTo } from './helpers';

function expectDrawnPreview(data: Awaited<ReturnType<typeof read>>) {
  const bars = data.state.nextRow?.bars ?? [];
  expect(data.previewGraphics).toHaveLength(bars.length);
  for (const [index, bar] of bars.entries()) {
    const graphic = required(data.previewGraphics[index]);
    expect(graphic.x).toBe(bar.x * 80);
    expect(graphic.y).toBe(804);
    expect(graphic.texture).toBe(`crystal-${bar.styleId % 5}-${bar.length}`);
    expect(graphic.width).toBe(bar.length * 80);
    expect(graphic.height).toBe(28);
  }
}

test.describe('real input and authoritative engine parity', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(
      !['desktop', 'mobile'].includes(info.project.name),
      'Interaction matrix: desktop mouse/keyboard and mobile touch.',
    );
    await open(page);
  });

  for (const edge of ['left', 'right'] as const) {
    test(`release past ${edge} board edge snaps and commits once`, async ({ page, isMobile }) => {
      // Put the movable teaching bar in the interior so both legal ends differ from its start.
      const initial = await read(page);
      const save = {
        ...initial.state,
        bars: initial.state.bars.map((bar) => (bar.id === 2 ? { ...bar, x: 3 } : bar)),
      };
      expect(createEngine().restoreRun(save).status).toBe('ok');
      await page.evaluate(
        (state) => localStorage.setItem('prismline.save.v1', JSON.stringify(state)),
        save,
      );
      await page.reload();
      await idle(page);
      const before = await read(page);
      const targets = before.moves.filter((move) => move.blockId === 2);
      const move = required(
        targets.sort((a, b) => a.targetX - b.targetX)[edge === 'left' ? 0 : targets.length - 1],
      );
      await drag(page, move, isMobile, true, edge === 'left' ? -4 : 5);
      await idle(page);
      const after = await read(page);
      expect(after.state.turnNumber).toBe(before.state.turnNumber + 1);
      expect(
        after.events
          .filter((event) => event.type === 'MoveCommitted')
          .map((event) => event.payload.toX),
      ).toEqual([move.targetX]);
      expectDrawnPreview(after);
    });
  }

  test('bottom-row drag tolerates 0.6 cell below the board', async ({ page, isMobile }) => {
    const before = await read(page);
    expect(required(before.state.bars.find((bar) => bar.id === 2)).y).toBe(9);
    await drag(page, { blockId: 2, targetX: 4 }, isMobile, true, 0, false, 1.1);
    await idle(page);
    const after = await read(page);
    expect(after.state.turnNumber).toBe(1);
    expect(after.events.filter((event) => event.type === 'MoveCommitted')).toHaveLength(1);
    expectDrawnPreview(after);
  });

  test('wobbly tap selects, resize preserves its preview, deliberate departure cancels', async ({
    page,
    isMobile,
  }) => {
    const before = await read(page);
    const cell = before.board.width / 8;
    await drag(page, { blockId: 2, targetX: 2 }, isMobile, true, 7 / cell);
    expect((await read(page)).selected?.blockId).toBe(2);
    await page.locator('#right').click();
    const selected = (await read(page)).selected;
    const viewport = required(page.viewportSize());
    await page.setViewportSize({ width: viewport.width - 8, height: viewport.height - 32 });
    await expect.poll(async () => (await read(page)).board.width).not.toBe(before.board.width);
    expect((await read(page)).selected).toEqual(selected);
    await page.locator('#cancel').click();
    await drag(page, { blockId: 2, targetX: 4 }, isMobile, true, 0, false, -2);
    expect((await read(page)).state).toEqual(before.state);
    await expect(page.locator('#status')).toHaveText('Slide a jewel. Let gravity make room.');
  });

  test('long drag, clamping, exact preview, duplicate and stale input', async ({
    page,
    isMobile,
  }) => {
    const before = await read(page);
    expect(before.preview).toEqual(before.state.nextRow);
    // Teaching bar B can travel across several cells; the far end is engine supplied.
    const moves = before.moves.filter((move) => move.blockId === 2);
    const move = moves.reduce((a, b) => (a.targetX > b.targetX ? a : b));
    const expected = createEngine().submitMove(before.state, {
      type: 'SubmitMove',
      runId: before.state.runId,
      expectedTurn: before.state.turnNumber,
      ...move,
    });
    expect(expected.status).toBe('accepted');
    await drag(page, move, isMobile, true, 0.7);
    const during = await read(page);
    expect(during.busy).toBe(true);
    expect(during.state).toEqual(expected.state);
    expect(during.events).toEqual(expected.events);
    const inserted = during.events.find((event) => event.type === 'RowInserted');
    expect(inserted?.payload.previewId).toBe(before.state.nextRow?.previewId);
    expect(
      inserted?.payload.bars.map(({ x, length, styleId }) => ({ x, length, styleId })),
    ).toEqual(before.state.nextRow?.bars.map(({ x, length, styleId }) => ({ x, length, styleId })));
    // Real second release/keyboard confirmation while the resolved turn is playing.
    await page.mouse.up();
    await page.keyboard.press('Enter');
    const staleBar = required(before.state.bars[0]);
    const stalePoint = {
      x: before.board.x + ((staleBar.x + 0.5) * before.board.width) / 8,
      y: before.board.y + ((staleBar.y + 0.5) * before.board.width) / 8,
    };
    if (isMobile) await page.touchscreen.tap(stalePoint.x, stalePoint.y);
    else await page.mouse.click(stalePoint.x, stalePoint.y);
    expect((await read(page)).state.turnNumber).toBe(1);
    expect((await read(page)).events).toEqual(expected.events);
    await idle(page);
    expect((await read(page)).state).toEqual(expected.state);
    expectDrawnPreview(await read(page));
  });

  test('reload during playback restores the resolved engine state', async ({ page, isMobile }) => {
    test.setTimeout(150_000);
    await drag(page, { blockId: 2, targetX: 4 }, isMobile);
    const during = await read(page);
    expect(during.busy).toBe(true);
    await page.reload();
    await idle(page);
    const restored = await read(page);
    expect(restored.state).toEqual(during.state);
    expect(restored.presentation.sort((a, b) => a.id - b.id)).toEqual(
      during.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
    );
  });

  test('no-op release and Escape during a captured drag preserve the entire state', async ({
    page,
    isMobile,
  }) => {
    const before = await read(page);
    // Move away and return before release: a no-op, rather than a tap.
    await drag(page, { blockId: 2, targetX: 4 }, isMobile, true, 0, true);
    expect((await read(page)).state).toEqual(before.state);
    const activeTouch = await drag(page, { blockId: 2, targetX: 4 }, isMobile, false);
    await page.keyboard.press('Escape');
    if (isMobile) {
      await required(activeTouch).send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
      await required(activeTouch).detach();
    } else await page.mouse.up();
    expect((await read(page)).state).toEqual(before.state);
    expect((await read(page)).paused).toBe(false);
  });

  test('tap-only and keyboard-only several-turn sequence, cancellation and live results', async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(150_000);
    const statusHistory = await page.evaluateHandle(() => {
      const status = document.querySelector('#status');
      if (!status) throw new Error('Status element missing');
      const history = [status.textContent];
      // Keep each text replacement, even if multiple announcements share a microtask.
      new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) history.push(node.textContent ?? '');
      }).observe(status, { childList: true });
      return history;
    });
    for (let turn = 0; turn < 4; turn++) {
      const before = await read(page);
      const move = turn === 0 ? { blockId: 2, targetX: 4 } : required(before.moves[0]);
      if (isMobile) await tapBar(page, move.blockId, true);
      else {
        await tabTo(page, '#game-surface');
        const count = before.state.bars.length;
        for (let i = 0; i <= count; i++) {
          await page.keyboard.press('ArrowRight');
          if ((await page.locator('#status').textContent())?.startsWith(`Bar ${move.blockId},`))
            break;
        }
        await page.keyboard.press('Enter');
      }
      await expect(page.locator('#status')).toContainText(`Bar ${move.blockId}, length`);
      expect((await read(page)).selected?.blockId).toBe(move.blockId);
      const bar = required(before.state.bars.find((item) => item.id === move.blockId));
      const right = move.targetX > bar.x;
      for (let step = 0; step < 8 && (await read(page)).selected?.x !== move.targetX; step++) {
        if (isMobile) await page.locator(right ? '#right' : '#left').tap();
        else await page.keyboard.press(right ? 'ArrowRight' : 'ArrowLeft');
      }
      if (isMobile) {
        const confirm = required(await page.locator('#commit').boundingBox());
        await page.locator('#commit').tap();
        await page.touchscreen.tap(confirm.x + confirm.width / 2, confirm.y + confirm.height / 2);
      } else {
        await page.keyboard.press('Enter');
        // Double confirm must commit exactly one turn, even if playback finishes between presses.
        await page.keyboard.press('Enter');
      }
      await idle(page);
      expect((await read(page)).state.turnNumber).toBe(turn + 1);
      if (turn === 0) {
        const points = (await read(page)).events.reduce(
          (sum, event) => sum + (event.type === 'RowsCleared' ? event.payload.pointsAwarded : 0),
          0,
        );
        expect(await statusHistory.jsonValue()).toContain(`Cleared 1 row, +${points}`);
      }
    }
    const before = await read(page);
    await tapBar(page, required(before.moves[0]).blockId, isMobile);
    await page.locator('#cancel').click();
    expect((await read(page)).selected).toBeNull();
    expect((await read(page)).state).toEqual(before.state);
    await page.locator('#pause').click();
    await tabTo(page, '#new-game');
    await page.keyboard.press('Enter');
    await expect(page.locator('#restart-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await statusHistory.dispose();
  });

  test('pause fast-forwards playback, freezes input, resumes, and confirms restart', async ({
    page,
    isMobile,
  }) => {
    await drag(page, { blockId: 2, targetX: 4 }, isMobile);
    const resolved = (await read(page)).state;
    await page.keyboard.press('p');
    await expect(page.locator('#pause-dialog')).toBeVisible();
    expect((await read(page)).busy).toBe(false);
    expect((await read(page)).paused).toBe(true);
    await page.keyboard.press('ArrowRight');
    expect((await read(page)).state).toEqual(resolved);
    await page.locator('#resume').click();
    expect((await read(page)).paused).toBe(false);
    await page.keyboard.press('Escape');
    await page.locator('#pause-restart').click();
    await expect(page.locator('#restart-dialog')).toBeVisible();
    await page.locator('#restart').click();
    expect((await read(page)).state.turnNumber).toBe(0);
    expect((await read(page)).state.runId).not.toBe(resolved.runId);
  });

  test('deadlocked valid save exposes Advance with its consequence; corrupt save recovers', async ({
    page,
  }) => {
    const engine = createEngine();
    const start = engine.newRun({
      type: 'NewRun',
      runId: 'e2e-deadlock',
      seed: 1,
      rulesVersion: RULES_VERSION,
      balanceVersion: BALANCE_VERSION,
      ...newRunProfile(),
    });
    expect(start.status).toBe('accepted');
    const save = { ...start.state, bars: [] };
    expect(engine.restoreRun(save).status).toBe('ok');
    await page.evaluate(
      (snapshot) => localStorage.setItem('prismline.save.v1', JSON.stringify(snapshot)),
      save,
    );
    await page.reload();
    await idle(page);
    await expect(page.locator('#advance')).toBeVisible();
    await expect(page.locator('#advance-note')).toContainText('Raises the board');
    await tabTo(page, '#advance');
    await page.keyboard.press('Enter');
    await idle(page);
    const advanced = await read(page);
    expect(advanced.state.turnNumber).toBe(1);
    expect(advanced.events.filter((event) => event.type === 'RowInserted')).toHaveLength(1);
    await expect(page.locator('#advance')).toBeHidden();
    await page.evaluate(() => localStorage.setItem('prismline.save.v1', '{broken'));
    await page.reload();
    await idle(page);
    await expect(page.locator('#status')).toContainText('could not be resumed');
    expect((await read(page)).state.turnNumber).toBe(0);
  });
});

test('four-viewport layout and visual regression evidence; complete run and retry', async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(240_000);
  await open(page);
  const start = await read(page);
  const viewport = required(page.viewportSize());
  for (const rect of [
    start.board,
    start.strip,
    required(await page.locator('.masthead').boundingBox()),
  ]) {
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height + 1);
  }
  expect(start.board.width / start.board.height).toBeCloseTo(8 / 10, 5);
  expect(start.board.width / 8).toBeCloseTo(start.board.height / 10, 5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const baselines = await page.evaluate(() => {
    const baseline = (node: Element) => {
      const marker = document.createElement('span');
      marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      node.append(marker);
      const y = marker.getBoundingClientRect().top;
      marker.remove();
      return y;
    };
    return {
      labels: [...document.querySelectorAll('.hud .label')].map(baseline),
      values: [...document.querySelectorAll('.hud #score, .hud #best')].map(baseline),
    };
  });
  for (const positions of [baselines.labels, baselines.values])
    expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(0.1);
  const pause = required(await page.locator('#pause').boundingBox());
  const masthead = required(await page.locator('.masthead').boundingBox());
  const hud = required(await page.locator('.hud').boundingBox());
  expect(masthead.y + masthead.height).toBeLessThanOrEqual(hud.y);
  expect(pause.y).toBeGreaterThanOrEqual(hud.y);
  expect(pause.y + pause.height).toBeLessThanOrEqual(hud.y + hud.height);
  await shot(page, info, 'start');
  await tapBar(page, 2, isMobile);
  await expect(page.locator('#selection-controls')).toBeVisible();
  for (const button of await page.locator('#selection-controls button').all()) {
    const rect = required(await button.boundingBox());
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
    expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height);
  }
  await shot(page, info, 'tap-selection');
  await page.locator('#cancel').click();
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  expect((await read(page)).busy).toBe(true);
  await shot(page, info, 'mid-animation');
  await idle(page);
  expect((await read(page)).state.score).toBe(
    (await read(page)).events.reduce(
      (sum, event) => sum + (event.type === 'RowsCleared' ? event.payload.pointsAwarded : 0),
      0,
    ),
  );
  await shot(page, info, 'after-clear');
  for (let i = 0; i < 150 && (await read(page)).state.phase !== 'GAME_OVER'; i++) {
    while (await page.locator('#encounter-close').isVisible())
      await page.locator('#encounter-close').click();
    const before = await read(page);
    if (before.moves.length) await drag(page, required(before.moves[0]), isMobile);
    else await page.locator('#advance').click();
    await idle(page);
    expect((await read(page)).state.turnNumber).toBe(before.state.turnNumber + 1);
  }
  const over = await read(page);
  expect(over.state.phase).toBe('GAME_OVER');
  await expect(page.locator('#over-title')).toHaveText('Top row occupied');
  await expect(page.locator('#final-score')).toHaveText(over.state.score.toLocaleString());
  await expect(page.locator('#final-best')).toHaveText(over.state.score.toLocaleString());
  expect(over.state.bars.some((bar) => bar.y === 0)).toBe(true);
  expect(over.marked).toEqual(over.state.bars.filter((bar) => bar.y === 0).map((bar) => bar.id));
  // The result card pops up centred over the dimmed board, as in other puzzle games.
  const card = required(await page.locator('.over-panel').boundingBox());
  const middle = card.y + card.height / 2;
  expect(card.x).toBeGreaterThanOrEqual(over.board.x);
  expect(card.x + card.width).toBeLessThanOrEqual(over.board.x + over.board.width + 1);
  expect(Math.abs(middle - (over.board.y + over.board.height / 2))).toBeLessThan(
    over.board.height * 0.1,
  );
  await shot(page, info, 'game-over');
  await page.locator('#retry').click();
  const fresh = await read(page);
  expect(fresh.state.runId).not.toBe(over.state.runId);
  expect(fresh.state.turnNumber).toBe(0);
  await expect(page.locator('#game-over')).toBeHidden();
});
