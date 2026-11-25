import { describe, it, expect } from 'vitest';
import { synthesizeMusic } from '../src/audio/music';

describe('original loop synthesis', () => {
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
