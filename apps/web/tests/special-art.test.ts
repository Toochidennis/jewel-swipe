import { describe, expect, it, vi } from 'vitest';
import { SPECIAL_ART, etchGlyph, specialTexture } from '../src/art/specials';
import type * as Phaser from 'phaser';

/** Any canvas call the jewel painter makes beyond the spied ones is a no-op recorder. */
const calls: string[] = [];
function canvas<T extends object>(spied: T): T {
  return new Proxy(spied, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      return (...args: unknown[]) => {
        calls.push(String(prop));
        return String(prop).startsWith('create') ? { addColorStop: () => {} } : args[0];
      };
    },
  });
}

describe('original etched special artwork', () => {
  it('has ten distinct contours and draws a recessed cut and a lit bevel for each', () => {
    expect(Object.keys(SPECIAL_ART)).toHaveLength(10);
    expect(new Set(Object.values(SPECIAL_ART).map((a) => JSON.stringify(a.paths))).size).toBe(10);
    for (const kind of Object.keys(SPECIAL_ART) as (keyof typeof SPECIAL_ART)[]) {
      const ctx = {
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        scale: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
      } as unknown as CanvasRenderingContext2D;
      etchGlyph(ctx, kind, 40, 40, 36);
      expect(ctx.stroke).toHaveBeenCalledTimes(SPECIAL_ART[kind].paths.length * 2);
    }
  });
  it('etches NEXT glyphs larger and heavier so thin contours (Spark, Comet) read at 320 px', () => {
    const widths: number[] = [];
    const scales: number[] = [];
    const c = {
      lineWidth: 0,
      drawImage: vi.fn(),
      scale: vi.fn((s: number) => scales.push(s)),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(() => widths.push(c.lineWidth)),
      fillText: vi.fn(),
    };
    const scene = {
      textures: {
        exists: () => false,
        get: () => ({ getSourceImage: () => ({ width: 160 }) }),
        createCanvas: () => ({ context: canvas(c), refresh: vi.fn() }),
      },
    } as unknown as Phaser.Scene;
    specialTexture(scene, { length: 2, styleId: 0, special: 'spark' }, true);
    expect(scales).toContain(12);
    // Glyph strokes are in the glyph's unit space; stone hairlines are in pixels.
    const glyph = () => Math.max(...widths.filter((w) => w < 0.5));
    expect(glyph()).toBeGreaterThanOrEqual(0.26);
    widths.length = 0;
    specialTexture(scene, { length: 2, styleId: 0, special: 'comet' });
    expect(glyph()).toBeCloseTo(0.19 * 1.15);
  });
  it('preserves the continuous glass body, caches only used variants and keeps NEXT glyphs unsquashed', () => {
    const c = {
      drawImage: vi.fn(),
      scale: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
    };
    const refresh = vi.fn();
    const scene = {
      textures: {
        exists: vi.fn(() => false),
        get: () => ({ getSourceImage: () => ({ width: 320 }) }),
        createCanvas: vi.fn(() => ({ context: canvas(c), refresh })),
      },
    } as unknown as Phaser.Scene;
    expect(specialTexture(scene, { length: 2, styleId: 1 })).toBe('crystal-1-2');
    const key = specialTexture(scene, { length: 2, styleId: 1, special: 'bounty', bountyAge: 8 });
    expect(key).toContain('bounty-8');
    expect(c.fillText).toHaveBeenCalledWith('80', expect.any(Number), 41);
    // The type is a set stone: a metal bezel and a faceted round, not a flat engraving.
    expect(calls.filter((call) => call === 'arc').length).toBeGreaterThanOrEqual(3);
    expect(calls).toContain('createRadialGradient');
    specialTexture(scene, { length: 2, styleId: 1, special: 'beam' }, true);
    expect(scene.textures.createCanvas).toHaveBeenLastCalledWith(
      expect.stringContaining('preview'),
      320,
      56,
    );
    vi.mocked(scene.textures.exists).mockReturnValue(true);
    specialTexture(scene, { length: 2, styleId: 1, special: 'bounty', bountyAge: 8 });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
