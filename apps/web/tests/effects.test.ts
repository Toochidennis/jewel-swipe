import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { Effects } from '../src/fx/effects';
import { TIMING } from '../src/fx/timing';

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
  return { fx: new Effects(scene as unknown as Phaser.Scene), configs, emitter };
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
    expect(h.emitter.setDepth).toHaveBeenCalledWith(-1);
    const config = h.configs[0];
    expect(config?.speed).toEqual({ min: 260, max: 460 });
    expect(config?.angle).toEqual({ min: 185, max: 355 });
    expect(config?.gravityY).toBeGreaterThanOrEqual(3200);
  });
});
