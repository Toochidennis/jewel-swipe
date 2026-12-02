import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { SpecialBursts } from '../src/fx/special-bursts';

type Fn = ReturnType<typeof vi.fn>;
function fakeScene() {
  const emitters: Record<string, { explode: Fn; killAll: Fn; pause: Fn; resume: Fn; destroy: Fn }> =
    {};
  const images: { destroy: Fn }[] = [];
  const tweens: { onComplete?: () => void; onUpdate?: () => void; targets: unknown }[] = [];
  const delayed: (() => void)[] = [];
  const timers: { remove: Fn }[] = [];
  const graphics = {
    setBlendMode: () => graphics,
    clear: vi.fn(() => graphics),
    lineStyle: vi.fn(() => graphics),
    beginPath: vi.fn(() => graphics),
    moveTo: vi.fn(() => graphics),
    lineTo: vi.fn(() => graphics),
    strokePath: vi.fn(() => graphics),
    destroy: vi.fn(),
  };
  const scene = {
    add: {
      particles: (_x: number, _y: number, texture: string) => {
        const e = {
          explode: vi.fn(),
          killAll: vi.fn(),
          pause: vi.fn(),
          resume: vi.fn(),
          destroy: vi.fn(),
          setParticleTint: vi.fn(),
          ops: { angle: { loadConfig: vi.fn() } },
        };
        emitters[texture] = e;
        return e;
      },
      image: () => {
        const image = {
          setBlendMode: () => image,
          setTint: () => image,
          setScale: () => image,
          setAlpha: () => image,
          destroy: vi.fn(),
        };
        images.push(image);
        return image;
      },
      graphics: () => graphics,
    },
    tweens: {
      add: vi.fn((config: (typeof tweens)[number]) => tweens.push(config)),
      killTweensOf: vi.fn(),
    },
    time: {
      delayedCall: (_ms: number, callback: () => void) => {
        delayed.push(callback);
        const timer = { remove: vi.fn() };
        timers.push(timer);
        return timer;
      },
    },
  } as unknown as Phaser.Scene;
  const board = {
    x: 100,
    y: 50,
    add: vi.fn(),
    bringToTop: vi.fn(),
    setPosition(x: number, y: number) {
      board.x = x;
      board.y = y;
    },
  };
  return {
    scene,
    board: board as unknown as Phaser.GameObjects.Container,
    rawBoard: board,
    emitters,
    images,
    tweens,
    delayed,
    timers,
    graphics,
  };
}

function pick<T>(map: Record<string, T>, key: string): T {
  const value = map[key];
  if (!value) throw Error(`No ${key} emitter`);
  return value;
}

const explosions = (e: { explode: Fn }) =>
  e.explode.mock.calls.reduce((sum, call) => sum + Number(call[0]), 0);

describe('special particle layers', () => {
  it('Nova throws debris, sparks and a camera kick; reduced thins it and skips the kick', () => {
    const full = fakeScene();
    new SpecialBursts(full.scene, full.board).nova(
      { x: 320, y: 400 },
      240,
      240,
      0xff86c4,
      360,
      false,
      110,
    );
    // The board jolts, then returns exactly to where it was.
    const jolt = full.tweens.find((t) => t.onUpdate);
    if (!jolt?.onUpdate || !jolt.onComplete) throw Error('No jolt');
    (jolt.targets as { k: number }).k = 0.1;
    jolt.onUpdate();
    expect(full.rawBoard.x).not.toBe(100);
    jolt.onComplete();
    expect([full.rawBoard.x, full.rawBoard.y]).toEqual([100, 50]);
    expect(full.images).toHaveLength(4);
    const thin = fakeScene();
    new SpecialBursts(thin.scene, thin.board).nova(
      { x: 320, y: 400 },
      240,
      240,
      0xff86c4,
      360,
      true,
      110,
    );
    expect(thin.tweens.some((t) => t.onUpdate)).toBe(false);
    expect(explosions(pick(thin.emitters, 'shard'))).toBeLessThan(
      explosions(pick(full.emitters, 'shard')),
    );
  });
  it('Beam lights every marked column and streams sparks upward', () => {
    const f = fakeScene();
    new SpecialBursts(f.scene, f.board).beam([2, 3], 600, 200, 0x72dfff, 360, false);
    expect(f.images).toHaveLength(4);
    expect(pick(f.emitters, 'dot').explode.mock.calls.length).toBe(8);
  });
  it('Comet sheds embers along the row over its flight; Drill bursts at the start and impact', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.comet(200, 0xb3adff, 360, false);
    expect(f.delayed).toHaveLength(10);
    bursts.drill([{ from: { x: 40, y: 600 }, to: { x: 40, y: 200 } }], 0xa7f0dc, 360, false);
    for (const callback of f.delayed) callback();
    expect(pick(f.emitters, 'shard').explode).toHaveBeenCalledWith(16, 40, 200);
  });
  it('Prism fans the spectrum and lands a burst on every target', () => {
    const f = fakeScene();
    new SpecialBursts(f.scene, f.board).prism({ x: 0, y: 0 }, [{ x: 80, y: 80 }], 360, false);
    expect(f.images).toHaveLength(6);
    f.delayed.forEach((callback) => callback());
    expect(pick(f.emitters, 'glint').explode).toHaveBeenCalledTimes(6);
  });
  it('bonuses have distinct signatures: starburst, crackling arcs, coin fountain, resonance', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.bonus('spark', { x: 0, y: 0 }, 0xffdb69, 225, false);
    bursts.bonus('surge', { x: 0, y: 0 }, 0xff9d61, 225, false);
    const arcs = f.tweens.find((t) => t.onUpdate);
    arcs?.onUpdate?.();
    expect(f.graphics.strokePath).toHaveBeenCalledTimes(6);
    arcs?.onComplete?.();
    expect(f.graphics.destroy).toHaveBeenCalled();
    bursts.bonus('bounty', { x: 0, y: 0 }, 0xffde82, 225, true);
    expect(pick(f.emitters, 'coin').explode).toHaveBeenCalled();
    bursts.bonus('resonance', { x: 0, y: 0 }, 0xe7b7ff, 225, false);
  });
  it('Magnet draws motes in; Guardian blooms on charge and sweeps the top row when spent', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.magnet({ x: 200, y: 200 }, 0xff9bc1, 300, false);
    expect(f.images).toHaveLength(15);
    bursts.guardian({ x: 200, y: 200 }, 0x8fe8ff, 225, false, false);
    bursts.guardian({ x: 320, y: 40 }, 0x8fe8ff, 225, true, true);
    expect(f.images).toHaveLength(15 + 2 + 8);
  });
  it('freezes with capture, and clear/destroy remove every live sprite and particle', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.bonus('spark', { x: 0, y: 0 }, 0xffdb69, 225, false);
    f.tweens[0]?.onComplete?.();
    expect(f.images[0]?.destroy).toHaveBeenCalled();
    bursts.freeze(true);
    expect(pick(f.emitters, 'dot').pause).toHaveBeenCalled();
    bursts.destroy();
    expect(pick(f.emitters, 'dot').resume).toHaveBeenCalled();
    expect(pick(f.emitters, 'dot').killAll).toHaveBeenCalled();
    expect(pick(f.emitters, 'dot').destroy).toHaveBeenCalled();
  });
  it('a cleared turn cancels pending stages, so none fires into a destroyed emitter', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.comet(200, 0xb3adff, 360, false);
    bursts.drill([{ from: { x: 40, y: 600 }, to: { x: 40, y: 200 } }], 0xa7f0dc, 360, false);
    bursts.prism({ x: 0, y: 0 }, [{ x: 80, y: 80 }], 360, false);
    expect(f.timers).toHaveLength(12);
    f.delayed[0]?.();
    bursts.destroy();
    // The fired timer left the set; the other eleven were removed without firing.
    expect(f.timers.filter((t) => t.remove.mock.calls.length)).toHaveLength(11);
  });
});
