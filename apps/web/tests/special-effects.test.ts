import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import type { EffectArea } from '@prismline/game-contracts';
import { drawTargetFrame } from '../src/fx/special-effects';

function graphics() {
  const g = {
    clear: vi.fn(),
    lineStyle: vi.fn(),
    fillStyle: vi.fn(),
    lineBetween: vi.fn(),
    fillCircle: vi.fn(),
    strokeEllipse: vi.fn(),
    fillEllipse: vi.fn(),
  };
  for (const m of Object.values(g)) m.mockReturnValue(g);
  return g as unknown as Phaser.GameObjects.Graphics;
}
describe('event-driven light geometry', () => {
  it('keeps an empty upward beam at its origin before the NO_TARGET cue', () => {
    const g = graphics();
    drawTargetFrame(g, { shape: 'beam', columns: [2], rows: [] }, { x: 200, y: 40 }, [], 1, false);
    expect(g.fillCircle).toHaveBeenCalledWith(200, 40, expect.any(Number));
  });
  it('travels upward in precisely the supplied beam columns', () => {
    const g = graphics();
    drawTargetFrame(
      g,
      { shape: 'beam', columns: [2, 3], rows: [3, 4] },
      { x: 240, y: 440 },
      [],
      1,
      false,
    );
    expect(g.fillCircle).toHaveBeenCalledWith(200, 280, expect.any(Number));
    expect(g.fillCircle).toHaveBeenCalledWith(280, 280, expect.any(Number));
  });
  it('uses the engine box, row, drill hit and Prism targets without discovering targets', () => {
    const g = graphics();
    const areas: EffectArea[] = [
      { shape: 'box', xFrom: 1, xTo: 3, yFrom: 4, yTo: 6 },
      { shape: 'row', row: 2 },
      { shape: 'drill', columns: [4], hits: [{ column: 4, blockId: 8, row: 8 }] },
      { shape: 'style', styleId: 2, cap: 4 },
    ];
    for (const area of areas)
      drawTargetFrame(g, area, { x: 100, y: 100 }, [{ x: 400, y: 600 }], 1, false);
    expect(g.strokeEllipse).toHaveBeenCalledWith(200, 440, 240, 240);
    expect(g.fillCircle).toHaveBeenCalledWith(640, 200, expect.any(Number));
    expect(g.fillCircle).toHaveBeenCalledWith(360, 680, expect.any(Number));
    expect(g.lineBetween).toHaveBeenCalledWith(100, 100, 400, 600);
  });
  it('reduced motion draws the same geometry at a fixed endpoint with opacity only', () => {
    const a = graphics(),
      b = graphics();
    const area: EffectArea = { shape: 'row', row: 3 };
    drawTargetFrame(a, area, { x: 0, y: 0 }, [], 0.1, true);
    drawTargetFrame(b, area, { x: 0, y: 0 }, [], 0.8, true);
    expect(vi.mocked(a.fillCircle).mock.calls).toEqual(vi.mocked(b.fillCircle).mock.calls);
    expect(vi.mocked(a.lineBetween).mock.calls).toEqual(vi.mocked(b.lineBetween).mock.calls);
  });
});
