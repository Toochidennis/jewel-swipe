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
      particles: (_x: number, _y: number, key: string, config: Record<string, unknown>) => {
        configs.push({ ...config, key });
        return emitter;
      },
    },
  };
  const board = { addAt: vi.fn(), add: vi.fn(), bringToTop: vi.fn() };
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
    expect(h.emitter.setParticleLifespan).toHaveBeenCalledWith(TIMING.normal.particleLife * 2.4);
    expect(h.emitter.setParticleTint).toHaveBeenCalledWith(0xff2a98);
    expect(h.emitter.explode).toHaveBeenCalledWith(12, 40, 760);
  });
  it('does not emit motion in reduced mode', () => {
    const h = harness();
    h.fx.burst(0, 0, 0xff2a98, 1, TIMING.reduced, true);
    expect(h.emitter.explode).not.toHaveBeenCalled();
  });
  it('bursts into faceted gem chunks that fly up over the board and fall, with sparkles', () => {
    const h = harness();
    const chunks = h.configs.find((c) => c.key === 'gem');
    const sparkles = h.configs.find((c) => c.key === 'glint');
    if (!chunks || !sparkles) throw Error('Missing chunk or sparkle emitter');
    // As in the reference, chunks fly in front of the settling jewels.
    expect(h.board.add).toHaveBeenCalledWith(h.emitter);
    expect(h.board.addAt).not.toHaveBeenCalled();
    const speed = chunks.speed as { min: number; max: number };
    const angle = chunks.angle as { min: number; max: number };
    const gravity = chunks.gravityY as number;
    // Mostly upward: every chunk leaves within 60 degrees of straight up.
    expect(angle.min).toBeGreaterThanOrEqual(210);
    expect(angle.max).toBeLessThanOrEqual(330);
    // A fast chunk rises more than a cell, then gravity brings it back down within its life.
    expect((speed.max * speed.max) / (2 * gravity)).toBeGreaterThan(CELL);
    const life = (TIMING.normal.particleLife * 2.4) / 1000;
    expect(-speed.max * life + 0.5 * gravity * life * life).toBeGreaterThan(0);
    h.fx.burst(40, 760, 0xff2a98, 1, TIMING.normal, false);
    // Two sparkles per cell on top of the chunks.
    expect(h.emitter.explode).toHaveBeenCalledWith(2, 40, 760);
  });
});
