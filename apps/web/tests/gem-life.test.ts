import { describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import { gemPoint, ignite, shimmer, specialOf } from '../src/fx/gem-life';

const sprite = (key: string) =>
  ({
    x: 80,
    y: 160,
    displayWidth: 240,
    displayHeight: 80,
    texture: { key },
  }) as unknown as Phaser.GameObjects.Image;

function fakeScene() {
  const images: { destroy: ReturnType<typeof vi.fn> }[] = [];
  const tweens: Record<string, unknown>[] = [];
  const image = () => {
    const item = {
      setBlendMode: () => item,
      setScale: () => item,
      setAlpha: () => item,
      setTint: () => item,
      destroy: vi.fn(),
    };
    images.push(item);
    return item;
  };
  const scene = {
    add: { image: vi.fn(image) },
    tweens: { add: vi.fn((config: Record<string, unknown>) => tweens.push(config)) },
  } as unknown as Phaser.Scene;
  const board = { add: vi.fn() } as unknown as Phaser.GameObjects.Container;
  return { scene, board, images, tweens };
}

describe('living special stones', () => {
  it('reads the special from a baked texture key, ignoring plain and petrified bars', () => {
    expect(specialOf('crystal-2-3-nova-0-960')).toBe('nova');
    expect(specialOf('crystal-1-2-bounty-4-preview-480')).toBe('bounty');
    expect(specialOf('crystal-1-2')).toBeNull();
    expect(specialOf('stone-3')).toBeNull();
  });
  it('centres the stone in the bar, left of the value on a Bounty', () => {
    expect(gemPoint(sprite('crystal-0-3-beam-0-960'))).toEqual({ x: 200, y: 200 });
    expect(gemPoint(sprite('crystal-0-3-bounty-2-960'))).toEqual({ x: 180, y: 200 });
    // One cell: the stone sits above its value instead of beside it.
    const single = { ...sprite('crystal-0-1-bounty-2-320'), displayWidth: 80 };
    expect(gemPoint(single as Phaser.GameObjects.Image)).toEqual({ x: 120, y: 160 + 80 * 0.39 });
  });
  it('a shimmer is one additive glint that cleans itself up', () => {
    const { scene, board, images, tweens } = fakeScene();
    const registry = new Set<Phaser.GameObjects.GameObject>();
    shimmer(scene, board, sprite('crystal-0-3-spark-0-960'), 360, registry);
    expect(images).toHaveLength(1);
    expect(registry.size).toBe(1);
    expect(tweens[0]).toMatchObject({ delay: 360, duration: 520 });
    (tweens[0]?.onComplete as () => void)();
    expect(images[0]?.destroy).toHaveBeenCalled();
    expect(registry.size).toBe(0);
  });
  it('ignition layers core, halo, ring and star, all removed when done', () => {
    const { scene, board, images, tweens } = fakeScene();
    const registry = new Set<Phaser.GameObjects.GameObject>();
    ignite(scene, board, sprite('crystal-0-3-nova-0-960'), 'nova', 384, registry);
    expect(images).toHaveLength(4);
    // Registered, so an interrupted turn can remove them before their tweens complete.
    expect(registry.size).toBe(4);
    expect(tweens.every((t) => t.duration === 384)).toBe(true);
    for (const t of tweens) (t.onComplete as () => void)();
    expect(registry.size).toBe(0);
    for (const image of images) expect(image.destroy).toHaveBeenCalled();
  });
});
