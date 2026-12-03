import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { SWEEP, SpecialBursts, arrival } from '../src/fx/special-bursts';

type Fn = ReturnType<typeof vi.fn>;
function fakeScene() {
  const emitters: Record<string, { explode: Fn; killAll: Fn; pause: Fn; resume: Fn; destroy: Fn }> =
    {};
  const images: { destroy: Fn; setPosition: Fn; setCrop: Fn }[] = [];
  const texts: { setText: Fn; destroy: Fn; active: boolean; y: number }[] = [];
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
    strokeRect: vi.fn(() => graphics),
    strokeCircle: vi.fn(() => graphics),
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
          setOrigin: () => image,
          setAngle: () => image,
          setCrop: vi.fn(() => image),
          setPosition: vi.fn(() => image),
          x: 0,
          y: 0,
          destroy: vi.fn(),
        };
        images.push(image);
        return image;
      },
      graphics: () => graphics,
      text: () => {
        const text = {
          setOrigin: () => text,
          setScale: () => text,
          setAlpha: () => text,
          setText: vi.fn(() => text),
          destroy: vi.fn(),
          active: true,
          y: 0,
        };
        texts.push(text);
        return text;
      },
    },
    tweens: {
      add: vi.fn((config: (typeof tweens)[number]) => tweens.push(config)),
      killTweensOf: vi.fn(),
    },
    time: {
      now: 0,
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
    texts,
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
  it('the board wave reaches each jewel in the direction of its special', () => {
    const origin = { x: 320, y: 600 };
    const near = { x: 320, y: 520 },
      far = { x: 40, y: 40 };
    expect(arrival('radial', origin, near)).toBeLessThan(arrival('radial', origin, far));
    expect(arrival('implode', origin, near)).toBeGreaterThan(arrival('implode', origin, far));
    expect(arrival('across', origin, { x: 0, y: 0 })).toBe(0);
    expect(arrival('across', origin, { x: 640, y: 0 })).toBe(1);
    expect(arrival('up', origin, { x: 0, y: 600 })).toBe(0);
    expect(arrival('up', origin, { x: 0, y: 0 })).toBe(1);
    expect(arrival('down', origin, { x: 0, y: 800 })).toBe(1);
    expect(new Set(Object.values(SWEEP))).toEqual(
      new Set(['radial', 'implode', 'across', 'up', 'down']),
    );
  });
  it('the whole board answers: flash, edge glow, front, and a glint on every jewel', () => {
    const f = fakeScene();
    const jewels = [
      { x: 40, y: 40 },
      { x: 600, y: 760 },
      { x: 320, y: 400 },
    ];
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.boardWave('nova', { x: 320, y: 600 }, 0xff86c4, jewels, 360, false, 1);
    // flash + 2 sprites per jewel; the edge and the circular front are drawn
    expect(f.images).toHaveLength(1 + jewels.length * 2);
    for (const t of f.tweens.filter((t) => t.onUpdate)) {
      t.onUpdate?.();
      t.onComplete?.();
    }
    expect(f.graphics.strokeRect).toHaveBeenCalled();
    expect(f.graphics.strokeCircle).toHaveBeenCalled();
    // Sweeping kinds move a straight front; reduced keeps the front, drops the flash and edge.
    const g = fakeScene();
    new SpecialBursts(g.scene, g.board).boardWave(
      'comet',
      { x: 0, y: 200 },
      0xb3adff,
      jewels,
      360,
      true,
      2,
    );
    expect(g.images).toHaveLength(1 + jewels.length * 2);
    new SpecialBursts(g.scene, g.board).boardWave(
      'beam',
      { x: 0, y: 600 },
      0x72dfff,
      [],
      360,
      true,
      1,
    );
    new SpecialBursts(g.scene, g.board).boardWave(
      'guardian',
      { x: 0, y: 40 },
      0x8fe8ff,
      [],
      360,
      true,
      1,
    );
    new SpecialBursts(g.scene, g.board).boardWave(
      'magnet',
      { x: 0, y: 40 },
      0xff9bc1,
      [],
      360,
      true,
      1,
    );
    new SpecialBursts(g.scene, g.board).boardWave(
      'prism',
      { x: 0, y: 40 },
      0xc7b1ff,
      jewels,
      360,
      false,
      1,
    );
  });
  it('specials in one wave share a single flash, and clear() stops every drawn clock', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    const jewels = [{ x: 40, y: 40 }];
    bursts.boardWave('nova', { x: 320, y: 600 }, 0xff86c4, jewels, 360, false, 1);
    const first = f.images.length;
    bursts.boardWave('spark', { x: 100, y: 600 }, 0xffdb69, jewels, 360, false, 2);
    // The follower adds only its drawn front: no flash, edge or glints.
    expect(f.images.length).toBe(first);
    bursts.clear();
    const kill = vi.mocked(f.scene.tweens.killTweensOf);
    expect(kill.mock.calls.filter(([target]) => 'p' in (target as object))).toHaveLength(3);
  });
  it('a special shouts its name; a chained special joins the same callout', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    bursts.boardWave('nova', { x: 320, y: 600 }, 0xff86c4, [], 360, false, 1);
    bursts.boardWave('comet', { x: 0, y: 200 }, 0xb3adff, [], 360, false, 2);
    expect(f.texts).toHaveLength(1);
    expect(f.texts[0]?.setText).toHaveBeenCalledWith('NOVA + COMET!');
    // Every non-Nova special jolts the board too.
    const g = fakeScene();
    new SpecialBursts(g.scene, g.board).boardWave(
      'beam',
      { x: 0, y: 600 },
      0x72dfff,
      [],
      360,
      false,
      1,
    );
    expect(g.tweens.some((t) => t.onUpdate && 'k' in (t.targets as object))).toBe(true);
    // The callout fades out and is released.
    const fade = f.tweens.filter((t) => t.targets === f.texts[0]).at(-1);
    fade?.onComplete?.();
    expect(f.texts[0]?.destroy).toHaveBeenCalled();
  });
  it('a cleared jewel breaks into crops of its own glass that fly and fall', () => {
    const f = fakeScene();
    const bursts = new SpecialBursts(f.scene, f.board);
    const sprite = {
      x: 80,
      y: 160,
      displayWidth: 160,
      displayHeight: 80,
      frame: { width: 320, height: 160 },
      texture: { key: 'crystal-1-2' },
    } as unknown as Phaser.GameObjects.Image;
    bursts.shatterGlass(sprite, 300, false);
    // Two cells, 2×2 pieces each, cropped from the texture.
    expect(f.images).toHaveLength(8);
    expect(f.images[0]?.setCrop).toHaveBeenCalledWith(0, 0, 80, 80);
    const clock = f.tweens.find((t) => t.onUpdate);
    if (!clock?.onUpdate || !clock.onComplete) throw Error('No shatter clock');
    (clock.targets as { p: number }).p = 0.5;
    clock.onUpdate();
    expect(f.images[0]?.setPosition).toHaveBeenCalled();
    clock.onComplete();
    expect(f.images.every((i) => i.destroy.mock.calls.length)).toBe(true);
    // Reduced effects: one piece per cell.
    const g = fakeScene();
    new SpecialBursts(g.scene, g.board).shatterGlass(sprite, 300, true);
    expect(g.images).toHaveLength(2);
  });
});
