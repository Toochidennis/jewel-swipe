import { afterEach, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/sound';
import { Preferences } from '../src/settings';
import { fetchMusic } from '../src/audio/loop';

vi.mock('../src/audio/loop', () => ({
  fetchMusic: vi.fn(async () => new ArrayBuffer(0)),
  loadMusic: vi.fn(async () => ({ length: 100 })),
}));
afterEach(() => vi.unstubAllGlobals());

it('starts once, stops the source on pause/hide, and restarts after Resume without another gesture', async () => {
  const document = { hidden: false, addEventListener: vi.fn() };
  vi.stubGlobal('document', document);
  const param = { setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() };
  const sources: {
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }[] = [];
  const context = {
    state: 'running',
    sampleRate: 100,
    currentTime: 0,
    destination: {},
    createGain: vi.fn(() => ({ gain: param, connect: vi.fn() })),
    createBuffer: vi.fn(() => ({
      getChannelData: () => new Float32Array(40),
      copyToChannel: vi.fn(),
    })),
    createBufferSource: vi.fn(() => {
      const source = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
      sources.push(source);
      return source;
    }),
    resume: vi.fn(async () => {
      context.state = 'running';
    }),
    suspend: vi.fn(async () => {
      context.state = 'suspended';
    }),
  };
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return context;
    }),
  );
  const prefs = new Preferences({ getItem: () => null, setItem: vi.fn() }, false);
  const sound = new Sound(prefs);
  expect(sound.musicReady).toBe(false);
  sound.attach();
  expect(fetchMusic).toHaveBeenCalledOnce();
  expect(context.createBufferSource).not.toHaveBeenCalled();
  sound.gesture({ isTrusted: true } as Event);
  expect(context.createBufferSource).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(sound.musicPlaying).toBe(true));
  expect(sound.musicReady).toBe(true);
  sound.volume();
  expect(sources).toHaveLength(1);
  sound.pause(true);
  expect(sources[0]?.stop).toHaveBeenCalledOnce();
  expect(sources[0]?.disconnect).toHaveBeenCalledOnce();
  expect(sound.musicPlaying).toBe(false);
  expect(sound.musicReady).toBe(true);
  // Capture-phase pointerdown unlocks before the Resume click clears pause.
  sound.gesture({ isTrusted: true } as Event);
  await Promise.resolve();
  sound.pause(false);
  await vi.waitFor(() => expect(sound.musicPlaying).toBe(true));
  expect(sources).toHaveLength(2);
  document.hidden = true;
  const visibility = document.addEventListener.mock.calls.find(
    ([name]) => name === 'visibilitychange',
  )?.[1];
  visibility();
  expect(sources[1]?.stop).toHaveBeenCalledOnce();
  expect(sources[1]?.disconnect).toHaveBeenCalledOnce();
  document.hidden = false;
  sound.pause(false);
  expect(sound.musicPlaying).toBe(false);
  sound.gesture({ isTrusted: true } as Event);
  await vi.waitFor(() => expect(sound.musicPlaying).toBe(true));
  prefs.set({ music: { volume: 0, muted: false } });
  sound.volume();
  expect(sources[2]?.stop).toHaveBeenCalledOnce();
});
