import { describe, expect, it } from 'vitest';
import { CueScheduler, cueGain, cuePitch } from '../src/audio/sound';

describe('sound scheduling without an AudioContext', () => {
  it('requires a gesture and respects pause, mute, and finite volume', () => {
    const s = new CueScheduler();
    expect(s.schedule('clear', 0, { volume: 1, muted: false })).toBeNull();
    s.gesture();
    expect(s.schedule('clear', 0, { volume: 1, muted: true })).toBeNull();
    s.paused = true;
    expect(s.schedule('clear', 0, { volume: 1, muted: false })).toBeNull();
    s.paused = false;
    expect(s.schedule('clear', 0, { volume: 0, muted: false })).toBeNull();
    expect(cueGain(NaN, false)).toBe(0);
    expect(cueGain(2, false)).toBe(0.5);
    expect(cueGain(-1, false)).toBe(0);
    expect(cueGain(1, true)).toBe(0);
  });
  it('debounces the same cue for 40ms and permits at most four voices', () => {
    const s = new CueScheduler();
    s.gesture();
    const prefs = { volume: 1, muted: false };
    expect(s.schedule('select', 0, prefs)).not.toBeNull();
    expect(s.schedule('select', 39, prefs)).toBeNull();
    expect(s.schedule('select', 40, prefs)).not.toBeNull();
    expect(s.schedule('slide', 40, prefs)).not.toBeNull();
    expect(s.schedule('land', 40, prefs)).not.toBeNull();
    expect(s.schedule('clear', 40, prefs)).toBeNull();
    expect(s.schedule('clear', 1000, prefs)).not.toBeNull();
    s.reset();
    expect(s.schedule('clear', 1001, prefs)).toBeNull();
  });
  it('limits jitter to three percent and cascade pitch to five semitones', () => {
    expect(cuePitch(1, 0)).toBeCloseTo(0.97);
    expect(cuePitch(1, 1)).toBeCloseTo(1.03);
    expect(cuePitch(6, 0.5)).toBeCloseTo(2 ** (5 / 12));
    expect(cuePitch(30, 0.5)).toBe(cuePitch(6, 0.5));
  });
});
