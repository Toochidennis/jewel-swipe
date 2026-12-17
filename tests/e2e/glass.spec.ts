import { newRunProfile } from './helpers';
import { writeFile } from 'node:fs/promises';
import { createEngine } from '@prismline/game-engine';
import { BALANCE_VERSION, RULES_VERSION, type GameState } from '@prismline/game-contracts';
import { test, expect, open, read, idle, drag, shot, required, tapBar } from './helpers';
import type { DebugWindow } from './helpers';

type Frame = { ms: number; positions: { id: number; x: number; y: number }[]; png: string };

test('jewel glass: lit bevels, a saturated face lit from the top left, rounded corners, one body', async ({
  page,
}) => {
  await open(page);
  const pixels = await page.evaluate(async () => {
    const modulePath = '/src/art/glass.ts';
    const { glassGem, GLASS } = await import(/* @vite-ignore */ modulePath);
    return GLASS.map((palette: readonly string[]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 80;
      const c = canvas.getContext('2d');
      if (!c) throw Error('No material context');
      glassGem(c, 320, 80, palette);
      const pixel = (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data];
      return {
        corner: pixel(1, 1),
        topBevel: pixel(160, 6),
        topEdge: pixel(160, 3),
        bottomBevel: pixel(160, 74),
        rightBevel: pixel(315, 40),
        centre: pixel(160, 44),
        faceEdge: pixel(20, 44),
        faceLit: pixel(40, 22),
        faceDeep: pixel(290, 62),
        innerRim: pixel(160, 13),
        seams: [79, 80, 81, 159, 160, 161, 239, 240, 241].map((x) => pixel(x, 52)),
      };
    });
  });
  const light = (rgba: number[]) => rgba.slice(0, 3).reduce((a, b) => a + b, 0);
  for (const p of pixels) {
    expect(required(p.corner[3]), 'rounded, cut-free corner').toBeLessThan(60);
    expect(required(p.centre[3])).toBe(255);
    expect(light(p.topBevel), 'top bevel catches the light').toBeGreaterThan(light(p.bottomBevel));
    expect(light(p.topEdge), 'edge blends into the bevel without a dark outline').toBeGreaterThan(
      light(p.topBevel) * 0.75,
    );
    expect(light(p.centre), 'face glows from inside').toBeGreaterThan(light(p.rightBevel));
    expect(light(p.faceLit), 'face lit from the top left').toBeGreaterThan(light(p.faceDeep));
    expect(Math.max(...required(p.innerRim).slice(0, 3)), 'luminous inner rim').toBeGreaterThan(
      200,
    );
    // No per-cell tiling: the face is continuous across cell boundaries.
    for (let i = 0; i < 9; i += 3) {
      const [a, b, c] = [p.seams[i], p.seams[i + 1], p.seams[i + 2]].map((x) => light(required(x)));
      expect(Math.abs(required(b) - (required(a) + required(c)) / 2)).toBeLessThan(24);
    }
  }
});

// Validate a supported stack whose post-clear phase has bars entering on different
// engine ticks. The engine validates the fixture and supplies all endpoints.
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

async function restore(page: import('@playwright/test').Page, state: GameState) {
  await page.evaluate((s) => localStorage.setItem('prismline.save.v1', JSON.stringify(s)), state);
  await page.reload();
  await idle(page);
}

test('deep glass, thin NEXT, tap/keyboard and Normal single-clear timing', async ({
  page,
  isMobile,
}, info) => {
  await open(page);
  await shot(page, info, 'glass-start');
  await tapBar(page, 2, isMobile);
  expect((await read(page)).selected?.blockId).toBe(2);
  await page.keyboard.press('Escape');
  await drag(page, { blockId: 2, targetX: 4 }, isMobile);
  await idle(page);
  const data = await read(page);
  console.log(info.project.name, 'glass single-clear ms', data.playbackMs);
  expect(data.events.filter((e) => e.type === 'RowsCleared')).toHaveLength(1);
  // Allow a few browser frames around the intended 0.85-1.0s cadence.
  expect(data.playbackMs).toBeGreaterThan(750);
  expect(data.playbackMs).toBeLessThan(1150);
  expect(data.presentation.sort((a, b) => a.id - b.id)).toEqual(
    data.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
  );
});

test('post-clear stack starts together in the first 30fps sample and reaches engine endpoints', async ({
  page,
  isMobile,
}, info) => {
  await page.clock.install({ time: new Date('2026-11-25T12:00:00Z') });
  // Retain the actual WebGL framebuffer for in-browser frame capture. The real Phaser
  // tweens render under a controlled browser clock; capture samples at 30 fps.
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
  const fixture = stackFixture();
  await restore(page, fixture.state);
  await page.clock.pauseAt(new Date('2026-11-25T13:00:00Z'));
  await page.clock.runFor(100);
  await page.evaluate(() => {
    const h = (window as unknown as DebugWindow).__prismline;
    const frames: Frame[] = [];
    const snapshots: HTMLCanvasElement[] = [];
    Reflect.set(window, '__stackSnapshots', snapshots);
    const capture = (ms: number) => {
      const source = requiredCanvas();
      const copy = document.createElement('canvas');
      copy.width = source.width;
      copy.height = source.height;
      const context = copy.getContext('2d');
      if (!context) throw Error('No frame copy context');
      context.drawImage(source, 0, 0);
      snapshots.push(copy);
      frames.push({ ms, positions: h.getPresentation(), png: '' });
    };
    Reflect.set(window, '__stackFrames', frames);
    Reflect.set(window, '__stackDone', false);
    let seenClear = false,
      start: number | null = null;
    function record(time: number) {
      const stage = h.playbackStage();
      if (stage === 'clear-burst') seenClear = true;
      if (seenClear && stage === 'falling') {
        start ??= time;
        const ms = time - start;
        capture(ms);
      } else if (start !== null) {
        capture(time - start);
        Reflect.set(window, '__stackDone', true);
        return;
      }
      setTimeout(() => record(performance.now()), 1000 / 30);
    }
    function requiredCanvas() {
      const canvas = document.querySelector('canvas');
      if (!canvas) throw Error('No game canvas');
      return canvas;
    }
    setTimeout(() => record(performance.now()), 1000 / 30);
  });
  await page.evaluate(() =>
    (window as unknown as DebugWindow).__prismline.captureAtStage('clear-burst'),
  );
  await drag(page, fixture.move, isMobile);
  await page.clock.runFor(700);
  expect(
    await page.evaluate(() => (window as unknown as DebugWindow).__prismline.captureHeld()),
  ).toBe(true);
  await shot(page, info, 'glass-clear');
  await page.evaluate(() => (window as unknown as DebugWindow).__prismline.captureAtStage(null));
  await page.clock.runFor(2200);
  await page.waitForFunction(() => Reflect.get(window, '__stackDone') === true);
  const frames = await page.evaluate(() => {
    const frames = Reflect.get(window, '__stackFrames') as Frame[];
    const snapshots = Reflect.get(window, '__stackSnapshots') as HTMLCanvasElement[];
    return frames.map((frame, i) => ({ ...frame, png: snapshots[i]?.toDataURL() ?? '' }));
  });
  await writeFile(
    `test-results/screenshots/${info.project.name}-stack-fall-frames.json`,
    JSON.stringify(
      frames.map(({ ms, positions }) => ({ ms, positions })),
      null,
      2,
    ),
  );
  expect(frames.length).toBeGreaterThanOrEqual(3);
  const firstSample = required(frames.find((f) => f.ms >= 25));
  for (const [id, from] of fixture.first) {
    const position = required(firstSample.positions.find((p) => p.id === id));
    expect(
      position.y,
      `bar ${id} from row ${from} has moved at ${firstSample.ms}ms`,
    ).toBeGreaterThan(from);
  }
  const last = required(frames.at(-1));
  for (const [id, to] of fixture.endpoints)
    expect(required(last.positions.find((p) => p.id === id)).y).toBe(to);
  console.log(
    info.project.name,
    'stack frames ms',
    frames.map((f) => Math.round(f.ms)),
    'first engine ticks',
    fixture.ticks,
  );
  const strip = await page.evaluate(async (frames) => {
    const images = await Promise.all(
      frames.map(
        (frame) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = frame.png;
          }),
      ),
    );
    const width = 240,
      height = 312,
      label = 30;
    const canvas = document.createElement('canvas');
    canvas.width = width * images.length;
    canvas.height = height + label;
    const c = canvas.getContext('2d');
    if (!c) throw Error('No strip context');
    c.fillStyle = '#1b0b36';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.font = '14px sans-serif';
    c.fillStyle = '#fff';
    images.forEach((img, i) => {
      c.drawImage(img, i * width, label, width, height);
      c.fillText(`${Math.round(frames[i]?.ms ?? 0)} ms`, i * width + 10, 20);
    });
    return canvas.toDataURL();
  }, frames);
  await writeFile(
    `test-results/screenshots/${info.project.name}-stack-fall-frames.png`,
    Buffer.from(strip.split(',')[1] ?? '', 'base64'),
  );
  await writeFile(
    `test-results/screenshots/${info.project.name}-stack-fall-frames.json`,
    JSON.stringify(
      frames.map(({ ms, positions }) => ({ ms, positions })),
      null,
      2,
    ),
  );
  await idle(page);
  const after = await read(page);
  expect(after.presentation.sort((a, b) => a.id - b.id)).toEqual(
    after.state.bars.map(({ id, x, y }) => ({ id, x, y })).sort((a, b) => a.id - b.id),
  );
});
