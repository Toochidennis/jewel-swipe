import { newRunProfile } from './helpers';
import { writeFile } from 'node:fs/promises';
import { createEngine } from '@prismline/game-engine';
import { BALANCE_VERSION, RULES_VERSION, type GameState } from '@prismline/game-contracts';
import { test, expect, open, read, idle, drag, shot, required, seedPlayerProfile } from './helpers';
import type { DebugWindow } from './helpers';
import type { Page, TestInfo } from '@playwright/test';
// High DPR material evidence is local to this spec, not the shared desktop baseline.
test.use({
  deviceScaleFactor: async ({ isMobile }, use, info) => {
    await use(
      info.project.name === 'desktop'
        ? 2
        : (info.project.use.deviceScaleFactor ?? (isMobile ? 3 : 1)),
    );
  },
});
function stackFixture() {
  const engine = createEngine();
  const initial = required(
    engine.newRun({
      type: 'NewRun',
      runId: 'glass-stack',
      seed: 1,
      rulesVersion: RULES_VERSION,
      balanceVersion: BALANCE_VERSION,
      ...newRunProfile(),
    }).state,
  );
  const state: GameState = {
    ...initial,
    nextBarId: 13,
    bars: [
      { id: 1, x: 1, y: 9, length: 2, styleId: 1 },
      { id: 2, x: 3, y: 9, length: 4, styleId: 0 },
      { id: 3, x: 7, y: 9, length: 1, styleId: 3 },
      { id: 4, x: 1, y: 7, length: 1, styleId: 2 },
      { id: 5, x: 0, y: 8, length: 2, styleId: 4 },
      { id: 6, x: 3, y: 8, length: 4, styleId: 1 },
      { id: 7, x: 7, y: 8, length: 1, styleId: 0 },
      { id: 8, x: 0, y: 7, length: 1, styleId: 3 },
      { id: 9, x: 3, y: 7, length: 4, styleId: 2 },
      { id: 10, x: 7, y: 7, length: 1, styleId: 4 },
      { id: 11, x: 3, y: 6, length: 4, styleId: 1 },
      { id: 12, x: 3, y: 5, length: 4, styleId: 0 },
    ],
  };
  expect(engine.restoreRun(state)).toMatchObject({ status: 'ok' });
  const move = { blockId: 4, targetX: 2 };
  const result = engine.submitMove(state, {
    type: 'SubmitMove',
    runId: state.runId,
    expectedTurn: state.turnNumber,
    ...move,
  });
  expect(result.status).toBe('accepted');
  expect(result.events.some((e) => e.type === 'RowsCleared' && e.payload.waveIndex >= 2)).toBe(
    true,
  );
  const clear = result.events.findIndex((e) => e.type === 'RowsCleared');
  const fallStart = result.events.findIndex((e, i) => i > clear && e.type === 'BarsFell');
  const first = new Map<number, number>(),
    endpoints = new Map<number, number>(),
    ticks = new Map<number, number>();
  for (let i = fallStart; result.events[i]?.type === 'BarsFell'; i++) {
    const event = result.events[i];
    if (event?.type !== 'BarsFell') break;
    for (const m of event.payload.moves) {
      if (!first.has(m.blockId)) {
        first.set(m.blockId, m.fromY);
        ticks.set(m.blockId, i - fallStart);
      }
      endpoints.set(m.blockId, m.toY);
    }
  }
  expect(new Set(first.values()).size).toBeGreaterThanOrEqual(3);
  expect(Math.max(...ticks.values())).toBeGreaterThanOrEqual(2);
  return { state, move, first: [...first], endpoints: [...endpoints], ticks: [...ticks] };
}

async function restore(page: Page, state: GameState) {
  await page.evaluate((s) => localStorage.setItem('prismline.save.v1', JSON.stringify(s)), state);
  await page.reload();
  await idle(page);
}

async function saveData(name: string, data: string) {
  await writeFile(
    `test-results/screenshots/${name}.png`,
    Buffer.from(required(data.split(',')[1]), 'base64'),
  );
}

// Samples the actual WebGL framebuffer. Browser time is controlled, physics and
// rendering are unchanged. Real-time performance is measured in the other specs.
async function record(page: Page) {
  await page.evaluate(() => {
    const frames: { ms: number; stage: string; canvas: HTMLCanvasElement }[] = [];
    Reflect.set(window, '__materialFrames', frames);
    const start = performance.now();
    Reflect.set(window, '__materialRecording', true);
    function sample() {
      if (!Reflect.get(window, '__materialRecording')) return;
      const source = document.querySelector('canvas');
      if (!source) throw Error('Missing framebuffer');
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 416;
      const c = canvas.getContext('2d');
      if (!c) throw Error('Missing copy context');
      c.drawImage(source, 0, 0, 320, 416);
      frames.push({
        ms: performance.now() - start,
        stage: (window as unknown as DebugWindow).__prismline.playbackStage(),
        canvas,
      });
      setTimeout(sample, 1000 / 30);
    }
    setTimeout(sample, 1000 / 30);
  });
}
async function strips(page: Page, info: TestInfo, prefix: string) {
  const result = await page.evaluate((prefix) => {
    Reflect.set(window, '__materialRecording', false);
    const frames = Reflect.get(window, '__materialFrames') as {
      ms: number;
      stage: string;
      canvas: HTMLCanvasElement;
    }[];
    const groups: Record<string, typeof frames> = {};
    if (prefix === 'teaching') {
      groups.slide = frames.filter((f) => f.ms < 150);
      groups['fall-landing'] = frames.filter((f) => f.stage === 'falling');
      const clear = frames.findIndex((f) => f.stage === 'clear');
      if (clear >= 0) groups.shatter = frames.slice(Math.max(0, clear - 1), clear + 19);
      groups.turn = frames;
    } else {
      groups.cascade = frames;
      const clear = frames.findIndex((f) => f.stage === 'clear-burst');
      const falling = frames.findIndex((f, i) => i > clear && f.stage === 'falling');
      groups['whole-stack'] = frames.slice(Math.max(0, falling - 1), falling + 12);
    }
    const output: Record<string, string> = {};
    for (const [name, items] of Object.entries(groups)) {
      if (!items.length) continue;
      const cols = 8,
        width = 200,
        height = 286;
      const canvas = document.createElement('canvas');
      canvas.width = cols * width;
      canvas.height = Math.ceil(items.length / cols) * height;
      const c = canvas.getContext('2d');
      if (!c) throw Error('No strip context');
      c.fillStyle = '#180b30';
      c.fillRect(0, 0, canvas.width, canvas.height);
      items.forEach((f, i) => {
        const x = (i % cols) * width,
          y = Math.floor(i / cols) * height;
        c.drawImage(f.canvas, x, y + 26, width, 260);
        c.fillStyle = '#fff';
        c.font = '12px sans-serif';
        c.fillText(`${Math.round(f.ms)} ms / ${f.stage}`, x + 4, y + 18);
      });
      output[name] = canvas.toDataURL();
    }
    return { output, samples: frames.map(({ ms, stage }) => ({ ms, stage })) };
  }, prefix);
  for (const [name, data] of Object.entries(result.output))
    await saveData(`${info.project.name}-glass-${prefix}-${name}-frames`, data);
  await writeFile(
    `test-results/screenshots/${info.project.name}-glass-${prefix}-samples.json`,
    JSON.stringify(result.samples, null, 2),
  );
  expect(result.samples.length).toBeGreaterThan(10);
}

test('section C: every hue, length four and 30fps clear, stack and cascade', async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(180_000);
  await page.clock.install({ time: new Date('2026-11-25T15:00:00Z') });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (this: HTMLCanvasElement, type: string, options?: Record<string, unknown>) {
        return Reflect.apply(original, this, [
          type,
          type.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options,
        ]);
      },
    });
  });
  await open(page);
  const initial = (await read(page)).state;
  const fixture = stackFixture();
  await restore(page, fixture.state);
  await shot(page, info, 'glass-material-board');
  const data = await read(page),
    cell = data.board.width / 8;
  for (const [name, bar] of [
    ...[0, 1, 2, 3, 4].map(
      (hue) => [`hue-${hue}`, required(fixture.state.bars.find((b) => b.styleId === hue))] as const,
    ),
    ['length-4', required(fixture.state.bars.find((b) => b.length === 4))] as const,
  ]) {
    const crop = await page.screenshot({
      path: `test-results/screenshots/${info.project.name}-glass-${name}-crop.png`,
      clip: {
        x: data.board.x + bar.x * cell,
        y: data.board.y + bar.y * cell,
        width: bar.length * cell,
        height: cell,
      },
    });
    const zoom = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width * 3;
      canvas.height = image.height * 3;
      const context = canvas.getContext('2d');
      if (!context) throw Error('No crop context');
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL();
    }, crop.toString('base64'));
    await saveData(`${info.project.name}-glass-${name}-zoom`, zoom);
  }
  await restore(page, initial);
  await page.clock.pauseAt(new Date('2026-11-25T16:00:00Z'));
  await page.clock.runFor(100);
  await record(page);
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  await page.clock.runFor(1550);
  await strips(page, info, 'teaching');
  await idle(page);
  await restore(page, fixture.state);
  await page.clock.runFor(100);
  await record(page);
  await drag(page, fixture.move, isMobile);
  await page.clock.runFor(2400);
  await strips(page, info, 'stack');
  await idle(page);
  const final = await read(page);
  expect(final.events.some((e) => e.type === 'RowsCleared' && e.payload.waveIndex >= 2)).toBe(true);
  expect(final.presentation.sort((a, b) => a.id - b.id)).toEqual(
    final.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
  );
});
test('round 12: board-only 30fps clear, shatter and stack fall', async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(180_000);
  await page.clock.install({ time: new Date('2026-11-25T15:00:00Z') });
  await open(page);
  const fixture = stackFixture();
  await restore(page, fixture.state);
  const board = (await read(page)).board;
  await page.clock.pauseAt(new Date('2026-11-25T16:00:00Z'));
  await page.clock.runFor(100);
  await drag(page, fixture.move, isMobile);
  const frames: { png: string; ms: number; stage: string }[] = [];
  for (let i = 1; i <= 60; i++) {
    await page.clock.runFor(1000 / 30);
    const stage = (await read(page)).stage;
    const png = await page.screenshot({
      clip: board,
      scale: 'css',
      path: `test-results/screenshots/${info.project.name}-r12-${String(i).padStart(2, '0')}.png`,
    });
    frames.push({ png: png.toString('base64'), ms: (i * 1000) / 30, stage });
  }
  const strip = await page.evaluate(async (frames) => {
    const width = 256,
      height = 356,
      cols = 8;
    const canvas = document.createElement('canvas');
    canvas.width = cols * width;
    canvas.height = Math.ceil(frames.length / cols) * height;
    const c = canvas.getContext('2d');
    if (!c) throw Error('No strip context');
    c.fillStyle = '#180b30';
    c.fillRect(0, 0, canvas.width, canvas.height);
    for (const [i, frame] of frames.entries()) {
      const image = new Image();
      image.src = `data:image/png;base64,${frame.png}`;
      await image.decode();
      const x = (i % cols) * width,
        y = Math.floor(i / cols) * height;
      c.drawImage(image, x, y + 24, width, 332);
      c.fillStyle = '#fff';
      c.font = '13px sans-serif';
      c.fillText(`${Math.round(frame.ms)} ms / ${frame.stage}`, x + 4, y + 17);
    }
    return canvas.toDataURL();
  }, frames);
  await saveData(`${info.project.name}-r12-clear-shatter-stack-30fps`, strip);
  await writeFile(
    `test-results/screenshots/${info.project.name}-r12-30fps.json`,
    JSON.stringify(
      frames.map(({ ms, stage }) => ({ ms, stage })),
      null,
      2,
    ),
  );
  expect(frames.some((f) => f.stage === 'clear')).toBe(true);
  expect(frames.some((f) => f.stage === 'clear-burst')).toBe(true);
  expect(frames.some((f) => f.stage === 'falling')).toBe(true);
  await page.clock.runFor(2400);
  await idle(page);
});

// Real-clock measurements are deliberately separate from deterministic frame capture.
test('section C: real stage timings and frame cadence', async ({ page, isMobile }, info) => {
  test.setTimeout(180_000);
  await open(page);
  const initial = (await read(page)).state;
  const engine = createEngine();
  const noClear = required(
    engine.enumerateLegalMoves(initial).find(
      (move) =>
        !engine
          .submitMove(initial, {
            type: 'SubmitMove',
            runId: initial.runId,
            expectedTurn: initial.turnNumber,
            ...move,
          })
          .events.some((e) => e.type === 'RowsCleared'),
    ),
  );
  const measurements: {
    name: string;
    ms: number;
    stages: { event: string; startMs: number; durationMs: number }[];
    fps: number;
    maxFrameMs: number;
  }[] = [];
  for (const [name, mode, move] of [
    ['single-clear', 'normal', { blockId: 2, targetX: 4 }],
    ['turbo', 'turbo', { blockId: 2, targetX: 4 }],
    ['single-clear', 'normal', { blockId: 2, targetX: 4 }],
    ['turbo', 'turbo', { blockId: 2, targetX: 4 }],
    ['single-clear', 'normal', { blockId: 2, targetX: 4 }],
    ['turbo', 'turbo', { blockId: 2, targetX: 4 }],
    ['no-clear', 'normal', noClear],
    ['reduced', 'reduced', { blockId: 2, targetX: 4 }],
  ] as const) {
    await restore(page, initial);
    await page.locator('#settings').click();
    await page.locator('#animation').selectOption(mode);
    await page.locator('#settings-close').click();
    await page.evaluate(() => {
      const deltas: number[] = [];
      Reflect.set(window, '__cadence', deltas);
      Reflect.set(window, '__cadenceActive', true);
      let last: number | undefined;
      function tick(now: number) {
        if (!Reflect.get(window, '__cadenceActive')) return;
        if (last !== undefined) deltas.push(now - last);
        last = now;
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await drag(page, move, isMobile);
    await idle(page);
    const data = await read(page);
    const detail = await page.evaluate(() => {
      Reflect.set(window, '__cadenceActive', false);
      const h = Reflect.get(window, '__prismline');
      const deltas = Reflect.get(window, '__cadence') as number[];
      return {
        stages: h.lastPlaybackStages(),
        fps: (1000 * deltas.length) / deltas.reduce((a, b) => a + b, 0),
        maxFrameMs: Math.max(...deltas),
      };
    });
    measurements.push({ name, ms: data.playbackMs, ...detail });
    console.log(info.project.name, name, JSON.stringify(measurements.at(-1)));
  }
  await writeFile(
    `test-results/screenshots/${info.project.name}-glass-metrics.json`,
    JSON.stringify(measurements, null, 2),
  );
  const median = (name: string) =>
    required(
      measurements
        .filter((m) => m.name === name)
        .map((m) => m.ms)
        .sort((a, b) => a - b)[1],
    );
  const normal = median('single-clear'),
    turbo = median('turbo'),
    ratio = turbo / normal;
  await writeFile(
    `test-results/screenshots/${info.project.name}-glass-timing-summary.json`,
    JSON.stringify({ trials: 3, normal, turbo, ratio }, null, 2),
  );
  console.log(info.project.name, 'median Turbo / Normal', ratio, { normal, turbo });
  expect(ratio, 'median real Turbo / Normal cadence').toBeGreaterThan(0.5);
  expect(ratio, 'median real Turbo / Normal cadence').toBeLessThan(0.67);
});

test('section C: level-up at 30fps including the real DOM light sweep', async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(180_000);
  await page.clock.install({ time: new Date('2026-11-25T15:00:00Z') });
  await open(page);
  const initial = (await read(page)).state;
  const result = createEngine().submitMove(initial, {
    type: 'SubmitMove',
    runId: initial.runId,
    expectedTurn: initial.turnNumber,
    blockId: 2,
    targetX: 4,
  });
  const points = result.events.reduce(
    (sum, e) => sum + (e.type === 'RowsCleared' ? e.payload.pointsAwarded : 0),
    0,
  );
  await seedPlayerProfile(page, 9);
  await restore(page, { ...initial, rowsClearedTotal: 9, score: points * 9 });
  await page.clock.pauseAt(new Date('2026-11-25T16:00:00Z'));
  await page.clock.runFor(100);
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  const frames: string[] = [];
  const board = (await read(page)).board;
  for (let frame = 0; frame < 66; frame++) {
    await page.clock.runFor(1000 / 30);
    frames.push((await page.screenshot({ clip: board, scale: 'css' })).toString('base64'));
  }
  const strip = await page.evaluate(async (frames) => {
    const images = await Promise.all(
      frames.map(
        (data) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = `data:image/png;base64,${data}`;
          }),
      ),
    );
    const canvas = document.createElement('canvas'),
      cols = 11,
      w = 160,
      h = 190;
    canvas.width = cols * w;
    canvas.height = Math.ceil(images.length / cols) * h;
    const c = canvas.getContext('2d');
    if (!c) throw Error('No strip context');
    c.fillStyle = '#180b30';
    c.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach((img, i) => {
      const x = (i % cols) * w,
        y = Math.floor(i / cols) * h;
      const scale = Math.min(w / img.width, (h - 20) / img.height);
      c.drawImage(
        img,
        x + (w - img.width * scale) / 2,
        y + 20,
        img.width * scale,
        img.height * scale,
      );
      c.fillStyle = '#fff';
      c.font = '12px sans-serif';
      c.fillText(`${Math.round(((i + 1) * 1000) / 30)} ms`, x + 4, y + 14);
    });
    return canvas.toDataURL();
  }, frames);
  await saveData(`${info.project.name}-glass-level-up-frames`, strip);
  expect((await read(page)).events.some((e) => e.type === 'LevelChanged')).toBe(true);
  await expect(page.locator('#level')).toHaveText('2');
});
