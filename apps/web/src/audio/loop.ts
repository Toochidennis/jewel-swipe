import musicUrl from './music.wav?url';

/** Fetch before the first gesture, without creating or unlocking an audio context. */
export async function fetchMusic(): Promise<ArrayBuffer> {
  const response = await fetch(musicUrl);
  if (!response.ok) throw new Error(`Music request failed: ${response.status}`);
  return response.arrayBuffer();
}

/** Decode asynchronously after a gesture; no synthesis on the input thread. */
export async function loadMusic(
  context: Pick<BaseAudioContext, 'decodeAudioData'>,
  prepared?: Promise<ArrayBuffer | undefined>,
): Promise<AudioBuffer> {
  return context.decodeAudioData((await prepared) ?? (await fetchMusic()));
}
