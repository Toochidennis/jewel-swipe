import { afterEach, describe, expect, it, vi } from 'vitest';
import { CueScheduler, Sound, cueGain, cuePitch } from '../src/audio/sound';
import { Preferences } from '../src/settings';

describe('trusted gesture unlock', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(['paused', 'muted'] as const)(
    'creates and resumes silently while %s and bakes noise once',
    (mode) => {
      vi.stubGlobal('document', { hidden: false });
      const param = {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      };
      const source = () => ({ frequency: param, connect: vi.fn(), start: vi.fn(), stop: vi.fn() });
      const context = {
        state: 'suspended',
        sampleRate: 100,
        currentTime: 0,
        destination: {},
        resume: vi.fn(async () => {
          context.state = 'running';
        }),
        createGain: vi.fn(() => ({ gain: param, connect: vi.fn() })),
        createBuffer: vi.fn(() => ({ getChannelData: () => new Float32Array(40) })),
        createOscillator: vi.fn(source),
        createBufferSource: vi.fn(source),
        createBiquadFilter: vi.fn(() => ({
          frequency: { value: 0 },
          Q: { value: 0 },
          connect: vi.fn(),
        })),
      };
      vi.stubGlobal(
        'AudioContext',
        vi.fn(function () {
          return context;
        }),
      );
      const prefs = new Preferences({ getItem: () => null, setItem: vi.fn() }, false);
      prefs.set({ music: { volume: 0.35, muted: true } });
      const sound = new Sound(prefs);
      sound.scheduler.paused = mode === 'paused';
      prefs.set({ sound: { volume: 0.5, muted: mode === 'muted' } });
      sound.gesture({ isTrusted: false } as Event);
      expect(context.resume).not.toHaveBeenCalled();
      sound.gesture({ isTrusted: true } as Event);
      expect(context.resume).toHaveBeenCalledOnce();
      expect(context.createOscillator).not.toHaveBeenCalled();
      expect(context.createBufferSource).not.toHaveBeenCalled();
      sound.scheduler.paused = false;
      prefs.set({ sound: { volume: 0.5, muted: false } });
      sound.play('select');
      sound.play('slide');
      sound.gesture({ isTrusted: true } as Event);
      expect(sound.cuesPlayed).toBe(2);
      expect(context.createBuffer).toHaveBeenCalledOnce();
      expect(context.createGain.mock.results[0]?.value.connect).toHaveBeenCalledOnce();
    },
  );
});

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
