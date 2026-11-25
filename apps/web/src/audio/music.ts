/** Original eight-bar, 100 BPM plucked constellation. No samples or external assets. */
export function synthesizeMusic(sampleRate: number): Float32Array<ArrayBuffer> {
  const work = musicChunks(sampleRate);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/** Yield before doing any synthesis, then spend at most a few ms in each idle slice. */
export async function synthesizeMusicAsync(
  sampleRate: number,
  idle: () => Promise<void> = () =>
    new Promise((resolve) => {
      if (typeof requestIdleCallback === 'function')
        requestIdleCallback(() => resolve(), { timeout: 100 });
      else setTimeout(resolve, 0);
    }),
): Promise<Float32Array<ArrayBuffer>> {
  await idle();
  const work = musicChunks(sampleRate);
  for (;;) {
    const start = performance.now();
    do {
      const step = work.next();
      if (step.done) return step.value;
    } while (performance.now() - start < 3);
    await idle();
  }
}

function* musicChunks(sampleRate: number): Generator<void, Float32Array<ArrayBuffer>> {
  const beat = 0.6,
    duration = beat * 32;
  const samples = new Float32Array(Math.round(sampleRate * duration));
  const chords = [
    [57, 60, 64],
    [53, 57, 60],
    [60, 64, 67],
    [55, 59, 62],
  ];
  const melody = [0, 2, 1, 2, 0, 1, 2, 1];
  for (let n = 0; n < 64; n++) {
    const chord = chords[Math.floor(n / 16)] ?? [57, 60, 64];
    const midi = (chord[melody[n % 8] ?? 0] ?? 60) + 12;
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const start = (n * beat) / 2;
    for (
      let i = Math.round(start * sampleRate);
      i < Math.min(samples.length, (start + 0.8) * sampleRate);
      i++
    ) {
      const t = i / sampleRate - start;
      const attack = Math.min(1, t / 0.008);
      const voice =
        Math.sin(2 * Math.PI * frequency * t) + 0.18 * Math.sin(4 * Math.PI * frequency * t);
      samples[i] = (samples[i] ?? 0) + voice * attack * Math.exp(-t * 7) * (n % 4 ? 0.12 : 0.18);
      if (i % 4096 === 0) yield;
    }
    if (n % 2 === 0) {
      const bass = 440 * 2 ** (((chord[0] ?? 57) - 24 - 69) / 12);
      for (
        let i = Math.round(start * sampleRate);
        i < Math.min(samples.length, (start + 0.5) * sampleRate);
        i++
      ) {
        const t = i / sampleRate - start;
        const kick =
          Math.sin(2 * Math.PI * (48 * t + 1.4 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 22);
        samples[i] =
          (samples[i] ?? 0) +
          0.12 * kick +
          0.1 * Math.sin(2 * Math.PI * bass * t) * Math.min(1, t / 0.015) * Math.exp(-t * 6);
        if (i % 4096 === 0) yield;
      }
    }
  }
  for (let i = 0; i < samples.length; i++) {
    samples[i] =
      (samples[i] ?? 0) *
      Math.min(1, i / (sampleRate * 0.02), (samples.length - 1 - i) / (sampleRate * 0.04));
    if (i % 4096 === 0) yield;
  }
  return samples;
}
