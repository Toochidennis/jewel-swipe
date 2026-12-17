import { afterEach, expect, it, vi } from 'vitest';
import { loadMusic } from '../src/audio/loop';

afterEach(() => vi.unstubAllGlobals());

it('fetches and asynchronously decodes the shipped loop without generating samples', async () => {
  const bytes = new ArrayBuffer(8);
  const buffer = { length: 4 } as AudioBuffer;
  const decodeAudioData = vi.fn(async () => buffer);
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => bytes }));
  vi.stubGlobal('fetch', fetch);
  expect(await loadMusic({ decodeAudioData })).toBe(buffer);
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('music.wav'));
  expect(decodeAudioData).toHaveBeenCalledExactlyOnceWith(bytes);
});

it('uses bytes fetched during page initialization without starting a second request', async () => {
  const bytes = new ArrayBuffer(8);
  const buffer = { length: 4 } as AudioBuffer;
  const decodeAudioData = vi.fn(async () => buffer);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(await loadMusic({ decodeAudioData }, Promise.resolve(bytes))).toBe(buffer);
  expect(fetch).not.toHaveBeenCalled();
  expect(decodeAudioData).toHaveBeenCalledExactlyOnceWith(bytes);
});

it('retries the fetch when initialization could not preload the loop', async () => {
  const bytes = new ArrayBuffer(8);
  const buffer = { length: 4 } as AudioBuffer;
  const decodeAudioData = vi.fn(async () => buffer);
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => bytes }));
  vi.stubGlobal('fetch', fetch);
  expect(await loadMusic({ decodeAudioData }, Promise.resolve(undefined))).toBe(buffer);
  expect(fetch).toHaveBeenCalledOnce();
});

it('rejects a missing asset without attempting to decode the error response', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 404 })),
  );
  const decodeAudioData = vi.fn();
  await expect(loadMusic({ decodeAudioData })).rejects.toThrow('Music request failed: 404');
  expect(decodeAudioData).not.toHaveBeenCalled();
});

it('propagates a decode failure so the sound lifecycle can retry on the next gesture', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) })),
  );
  const decodeAudioData = vi.fn(async () => {
    throw new Error('decode failed');
  });
  await expect(loadMusic({ decodeAudioData })).rejects.toThrow('decode failed');
});
