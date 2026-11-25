import { readFile } from 'node:fs/promises';
import { describe, it, expect } from 'vitest';
import { synthesizeMusic } from '../src/audio/music';

describe('original loop synthesis', () => {
  it('ships the original loop pre-rendered so readiness never depends on idle time', async () => {
    const wav = await readFile(new URL('../src/audio/music.wav', import.meta.url));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt16LE(34)).toBe(16);
    const expected = synthesizeMusic(24000);
    expect(wav.length).toBe(44 + expected.length * 2);
    for (let i = 0; i < expected.length; i++) {
      if (wav.readInt16LE(44 + i * 2) !== Math.round((expected[i] ?? 0) * 32767))
        throw Error(`Music asset differs from original synthesis at sample ${i}`);
    }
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
