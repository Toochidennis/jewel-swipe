import { describe, it, expect } from 'vitest';
import { synthesizeMusic, synthesizeMusicAsync } from '../src/audio/music';

describe('original loop synthesis', () => {
  it('yields before rendering and preserves the loop across idle slices', async () => {
    let slices = 0;
    const rendering = synthesizeMusicAsync(8000, async () => {
      slices++;
    });
    expect(slices).toBe(1);
    const samples = await rendering;
    expect(slices).toBeGreaterThan(1);
    expect(samples).toEqual(synthesizeMusic(8000));
  });
  it('produces a deterministic bounded eight-bar loop with a silent seam', () => {
    const a = synthesizeMusic(8000);
    const b = synthesizeMusic(8000);
    expect(a).toEqual(b);
    expect(a.length).toBe(153600);
    expect(a[0]).toBe(0);
    expect(Math.abs(a[a.length - 1] ?? 1)).toBeLessThan(0.001);
    let peak = 0,
      energy = 0;
    for (const sample of a) {
      peak = Math.max(peak, Math.abs(sample));
      energy += sample * sample;
    }
    expect(peak).toBeLessThan(0.9);
    expect(energy / a.length).toBeGreaterThan(0.001);
  });
});
