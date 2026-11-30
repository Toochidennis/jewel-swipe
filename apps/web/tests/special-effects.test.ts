import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import type { EffectArea, GameEvent } from '@prismline/game-contracts';
import { drawTargetFrame, boreTravel, lightPath } from '../src/fx/special-effects';
import { SPECIAL_LIGHT_SCALE, TIMING, playbackBudget } from '../src/fx/timing';

function graphics() {
  const g = {
    clear: vi.fn(),
    lineStyle: vi.fn(),
    fillStyle: vi.fn(),
    lineBetween: vi.fn(),
    fillCircle: vi.fn(),
    strokeCircle: vi.fn(),
    strokeEllipse: vi.fn(),
    fillEllipse: vi.fn(),
    fillTriangle: vi.fn(),
    fillRect: vi.fn(),
  };
  for (const m of Object.values(g)) m.mockReturnValue(g);
  return g as unknown as Phaser.GameObjects.Graphics;
}
type Mock = ReturnType<typeof vi.fn>;
const calls = (g: Phaser.GameObjects.Graphics, name: string) =>
  (g as unknown as Record<string, Mock>)[name]?.mock.calls as number[][];
const widest = (g: Phaser.GameObjects.Graphics) =>
  Math.max(...calls(g, 'lineStyle').map((c) => c[0] ?? 0));
const FULL = [0, 1, 2, 3, 4, 5, 6, 7, 8];

describe('event-driven light geometry', () => {
  it('keeps an empty upward beam at its origin before the NO_TARGET cue', () => {
    const g = graphics();
    drawTargetFrame(
      g,
      { shape: 'beam', columns: [2], rows: [], fallback: null },
      { x: 200, y: 40 },
      [],
      1,
      false,
    );
    expect(g.fillCircle).toHaveBeenCalledWith(200, 40, expect.any(Number));
  });
  it('travels upward in precisely the supplied beam columns', () => {
    const g = graphics();
    drawTargetFrame(
      g,
      { shape: 'beam', columns: [2, 3], rows: [3, 4], fallback: null },
      { x: 240, y: 440 },
      [],
      1,
      false,
    );
    expect(g.fillCircle).toHaveBeenCalledWith(200, 280, expect.any(Number));
    expect(g.fillCircle).toHaveBeenCalledWith(280, 280, expect.any(Number));
  });
  it('the Beam reads as a wide glowing shaft over a full-height band', () => {
    const g = graphics();
    const area: EffectArea = { shape: 'beam', columns: [1], rows: FULL, fallback: null };
    drawTargetFrame(g, area, { x: 120, y: 760 }, [], 0.6, false);
    // A soft column-wide halo plus a bright core.
    expect(widest(g)).toBeGreaterThanOrEqual(40);
    drawTargetFrame(g, area, { x: 120, y: 760 }, [], 1, false);
    expect(g.fillCircle).toHaveBeenCalledWith(120, 40, expect.any(Number));
  });
  it('a fallback Beam rises in its own column, then bends to the fallback bar', () => {
    const g = graphics();
    drawTargetFrame(
      g,
      { shape: 'beam', columns: [0], rows: FULL, fallback: 5 },
      { x: 40, y: 760 },
      [{ x: 440, y: 680 }],
      1,
      false,
    );
    expect(g.fillCircle).toHaveBeenCalledWith(440, 680, expect.any(Number));
    const segments = calls(g, 'lineBetween');
    // It leaves the origin travelling up its own column...
    const first = segments.find((s) => s[0] === 40 && s[1] === 760);
    expect(first).toBeDefined();
    expect(first?.[3]).toBeLessThan(760);
    expect(Math.abs((first?.[2] ?? 0) - 40)).toBeLessThan(Math.abs((first?.[3] ?? 0) - 760));
    // ...and arcs above the target before landing on it.
    expect(Math.min(...segments.map((s) => s[3] ?? 1e9))).toBeLessThan(680);
  });
  it('the Nova flashes a bright core, then a shock ring fills the box and lights the bars inside', () => {
    const area: EffectArea = { shape: 'box', xFrom: 1, xTo: 3, yFrom: 4, yTo: 6 };
    const early = graphics();
    drawTargetFrame(early, area, { x: 200, y: 440 }, [{ x: 120, y: 360 }], 0.08, false);
    const core = calls(early, 'fillCircle').filter((c) => c[0] === 200 && c[1] === 440);
    expect(Math.max(...core.map((c) => c[2] ?? 0))).toBeGreaterThanOrEqual(40);
    const late = graphics();
    drawTargetFrame(late, area, { x: 200, y: 440 }, [{ x: 120, y: 360 }], 1, false);
    expect(late.strokeEllipse).toHaveBeenCalledWith(200, 440, 240, 240);
    // The front is a thick bright ring, not a hairline.
    expect(widest(late)).toBeGreaterThanOrEqual(10);
    // The bar inside the box catches the light.
    expect(late.fillCircle).toHaveBeenCalledWith(120, 360, expect.any(Number));
  });
  it('the Drill bit bores downward to a hit below with the trail behind it', () => {
    const area: EffectArea = {
      shape: 'drill',
      columns: [4],
      hits: [{ column: 4, blockId: 8, row: 8 }],
      fallback: null,
    };
    const g = graphics();
    drawTargetFrame(g, area, { x: 360, y: 120 }, [], 0.5, false);
    const [bit] = calls(g, 'fillTriangle');
    // The tip (first vertex) points down, ahead of its base.
    expect(bit?.[1]).toBeGreaterThan(bit?.[3] ?? 0);
    const end = graphics();
    drawTargetFrame(end, area, { x: 360, y: 120 }, [], 1, false);
    expect(end.fillCircle).toHaveBeenCalledWith(360, 680, expect.any(Number));
  });
  it('the Drill bores UP when the hit row is above the Drill', () => {
    const g = graphics();
    const area: EffectArea = {
      shape: 'drill',
      columns: [0, 1],
      hits: [
        { column: 0, blockId: 3, row: 8 },
        { column: 1, blockId: 3, row: 8 },
      ],
      fallback: null,
    };
    drawTargetFrame(g, area, { x: 80, y: 760 }, [{ x: 80, y: 680 }], 0.5, false);
    const bits = calls(g, 'fillTriangle');
    expect(bits.length).toBe(2);
    for (const tri of bits) expect(tri[1]).toBeLessThan(tri[3] ?? 0);
    // Trail marks (chevron arms, centred on column 0) sit below the head, never above it.
    const head = bits[0]?.[1] ?? 0;
    const marks = calls(g, 'lineBetween').filter((s) => Math.abs((s[0] ?? 0) - 40) === 10);
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) expect(m[1]).toBeGreaterThan(head);
    const end = graphics();
    drawTargetFrame(end, area, { x: 80, y: 760 }, [{ x: 80, y: 680 }], 1, false);
    expect(end.fillCircle).toHaveBeenCalledWith(40, 680, expect.any(Number));
    expect(end.fillCircle).toHaveBeenCalledWith(120, 680, expect.any(Number));
  });
  it('a fallback Drill curves from the Drill to the fallback bar and sparks there', () => {
    const g = graphics();
    const origin = { x: 80, y: 760 },
      target = { x: 480, y: 600 };
    drawTargetFrame(
      g,
      {
        shape: 'drill',
        columns: [0, 1],
        hits: [
          { column: 0, blockId: null, row: null },
          { column: 1, blockId: null, row: null },
        ],
        fallback: 6,
      },
      origin,
      [target],
      1,
      false,
    );
    expect(g.fillCircle).toHaveBeenCalledWith(480, 600, expect.any(Number));
    expect(calls(g, 'fillTriangle').length).toBe(1);
    // Curved: some trail vertex lies well off the straight chord.
    const off = calls(g, 'lineBetween').some((s) => {
      const [x = 0, y = 0] = s;
      const cross = (target.x - origin.x) * (y - origin.y) - (target.y - origin.y) * (x - origin.x);
      return Math.abs(cross) / Math.hypot(400, 160) > 20;
    });
    expect(off).toBe(true);
    // Impact spark: radial spikes starting around the target.
    const spikes = calls(g, 'lineBetween').filter(
      (s) => Math.hypot((s[0] ?? 0) - 480, (s[1] ?? 0) - 600) < 30,
    );
    expect(spikes.length).toBeGreaterThanOrEqual(6);
  });
  it('skips drill columns that hit nothing when there is no fallback', () => {
    const g = graphics();
    drawTargetFrame(
      g,
      {
        shape: 'drill',
        columns: [2],
        hits: [{ column: 2, blockId: null, row: null }],
        fallback: null,
      },
      { x: 200, y: 400 },
      [],
      1,
      false,
    );
    expect(g.fillTriangle).not.toHaveBeenCalled();
  });
  it('the Prism refracts into several coloured rays landing on each target', () => {
    const g = graphics();
    const area: EffectArea = { shape: 'style', styleId: 2, cap: 4 };
    drawTargetFrame(g, area, { x: 100, y: 100 }, [{ x: 400, y: 600 }], 1, false);
    expect(g.lineBetween).toHaveBeenCalledWith(100, 100, 400, 600);
    const colors = new Set(calls(g, 'lineStyle').map((c) => c[1]));
    expect(colors.size).toBeGreaterThanOrEqual(5);
    // The rays fan out and re-converge on the bar.
    const ends = calls(g, 'lineBetween').filter(
      (s) => Math.hypot((s[2] ?? 0) - 400, (s[3] ?? 0) - 600) < 30,
    );
    expect(ends.length).toBeGreaterThanOrEqual(5);
    expect(g.fillCircle).toHaveBeenCalledWith(400, 600, expect.any(Number));
  });
  it('keeps the Comet row sweep', () => {
    const g = graphics();
    drawTargetFrame(g, { shape: 'row', row: 2 }, { x: 0, y: 0 }, [], 1, false);
    expect(g.fillCircle).toHaveBeenCalledWith(640, 200, expect.any(Number));
    const none = graphics();
    drawTargetFrame(none, { shape: 'row', row: null }, { x: 0, y: 0 }, [], 1, false);
    expect(none.lineBetween).not.toHaveBeenCalled();
  });
  it('reduced motion draws the same geometry at a fixed endpoint with opacity only', () => {
    const areas: EffectArea[] = [
      { shape: 'row', row: 3 },
      { shape: 'box', xFrom: 1, xTo: 3, yFrom: 4, yTo: 6 },
      { shape: 'beam', columns: [0], rows: [0, 1], fallback: 5 },
      {
        shape: 'drill',
        columns: [0],
        hits: [{ column: 0, blockId: 3, row: 1 }],
        fallback: null,
      },
      { shape: 'style', styleId: 1, cap: 4 },
    ];
    for (const area of areas) {
      const a = graphics(),
        b = graphics();
      drawTargetFrame(a, area, { x: 40, y: 400 }, [{ x: 300, y: 200 }], 0.1, true);
      drawTargetFrame(b, area, { x: 40, y: 400 }, [{ x: 300, y: 200 }], 0.8, true);
      for (const m of ['fillCircle', 'lineBetween', 'strokeEllipse', 'fillTriangle'])
        expect(calls(a, m)).toEqual(calls(b, m));
    }
  });
});

describe('light path helpers', () => {
  it('bore travel accelerates and arrives before the impact phase', () => {
    expect(boreTravel(0)).toBe(0);
    expect(boreTravel(0.35)).toBeLessThan(0.5);
    expect(boreTravel(0.7)).toBe(1);
    expect(boreTravel(1)).toBe(1);
  });
  it('a straight path interpolates; a bent path leaves along its control direction', () => {
    const a = { x: 0, y: 100 },
      b = { x: 100, y: 0 };
    expect(lightPath(a, b, null, 0.5)).toEqual({ x: 50, y: 50 });
    const bent = lightPath(a, b, { x: 0, y: 0 }, 0.1);
    // Starts by rising (control straight above), so it moves more up than across.
    expect(100 - bent.y).toBeGreaterThan(bent.x);
    expect(lightPath(a, b, { x: 0, y: 0 }, 1)).toEqual(b);
  });
  it('budgets the longer special light used by playback', () => {
    const event = { type: 'SpecialTargeted' } as GameEvent;
    expect(SPECIAL_LIGHT_SCALE).toBeGreaterThan(1);
    expect(playbackBudget([event], TIMING.normal)).toBeCloseTo(
      TIMING.normal.slide * 3 * SPECIAL_LIGHT_SCALE,
    );
  });
});
