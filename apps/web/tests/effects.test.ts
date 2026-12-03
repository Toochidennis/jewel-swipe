import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { Effects } from '../src/fx/effects';
import { TIMING } from '../src/fx/timing';
import { CELL } from '../src/game/jewels';

function harness() {
  const configs: Record<string, unknown>[] = [];
  const emitter = {
    setDepth: vi.fn().mockReturnThis(),
    setParticleLifespan: vi.fn().mockReturnThis(),
    setParticleTint: vi.fn().mockReturnThis(),
    explode: vi.fn(),
    maxAliveParticles: 0,
  };
  const scene = {
    add: {
      image: () => ({
        setVisible() {
          return this;
        },
        setDepth() {
          return this;
        },
      }),
      particles: (_x: number, _y: number, _key: string, config: Record<string, unknown>) => {
        configs.push(config);
        return emitter;
      },
    },
  };
  const board = { addAt: vi.fn() };
  return {
    fx: new Effects(
      scene as unknown as Phaser.Scene,
      board as unknown as Phaser.GameObjects.Container,
    ),
    configs,
    emitter,
    board,
  };
}

describe('coloured glass fracture', () => {
  it('keeps saturated facets while fragments spin, fall and fade without shrinking to dots', () => {
    const h = harness(),
      config = h.configs[0];
    expect(config?.blendMode).toBe('NORMAL');
    expect(config?.gravityY).toBeGreaterThanOrEqual(700);
    expect(config?.rotate).toEqual(
      expect.objectContaining({ start: expect.any(Number), end: expect.any(Number) }),
    );
    expect(config?.scale).toEqual(
      expect.objectContaining({ min: expect.any(Number), max: expect.any(Number) }),
    );
    h.fx.burst(40, 760, 0xff2a98, 1, TIMING.normal, false);
    expect(h.emitter.setParticleLifespan).toHaveBeenCalledWith(200);
    expect(h.emitter.setParticleTint).toHaveBeenCalledWith(0xff2a98);
    expect(h.emitter.explode).toHaveBeenCalledWith(10, 40, 760);
  });
  it('does not emit motion in reduced mode', () => {
    const h = harness();
    h.fx.burst(0, 0, 0xff2a98, 1, TIMING.reduced, true);
    expect(h.emitter.explode).not.toHaveBeenCalled();
  });
  it('throws shards beyond the cleared row and renders them behind settling glass', () => {
    const h = harness();
    expect(h.board.addAt).toHaveBeenCalledWith(h.emitter, 1);
    expect(h.emitter.setDepth).not.toHaveBeenCalledWith(-1);
    const config = h.configs[0];
    expect(config?.speed).toEqual({ min: 700, max: 1000 });
    expect(config?.angle).toEqual({ min: 200, max: 340 });
    expect(config?.gravityY).toBe(14000);
    // At a still-visible 150 ms, side-facing facets travel beyond one cell.
    const speed = config?.speed as { min: number; max: number };
    const gravity = config?.gravityY as number;
    expect(speed.min * Math.cos((20 * Math.PI) / 180) * 0.15).toBeGreaterThan(CELL);
    // Even the fastest upward fragment turns and drops below the cleared row.
    expect(speed.max / gravity).toBeLessThan(0.1);
    expect(-speed.max * 0.2 + 0.5 * gravity * 0.2 ** 2).toBeGreaterThan(CELL / 2);
    h.fx.burst(40, 760, 0xff2a98, 1, TIMING.normal, false);
    const life = h.emitter.setParticleLifespan.mock.calls[0]?.[0] as number;
    expect(life).toBeLessThan(TIMING.normal.fallMin * 3);
  });
});
