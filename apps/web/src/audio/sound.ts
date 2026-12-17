import { fetchMusic, loadMusic } from './loop';
import type { Preferences } from '../settings';
export type Cue =
  | 'select'
  | 'slide'
  | 'land'
  | 'energize'
  | 'clear'
  | 'cascade'
  | 'rise'
  | 'level'
  | 'over'
  | 'spark'
  | 'nova'
  | 'beam'
  | 'magnet'
  | 'echo'
  | 'guardian';
const tones: Record<Cue, [number, number, number]> = {
  select: [1046, 1318, 70],
  slide: [880, 1174, 80],
  land: [180, 100, 90],
  energize: [520, 1040, 130],
  clear: [1174, 2349, 220],
  cascade: [740, 1480, 160],
  rise: [220, 440, 180],
  level: [660, 1320, 260],
  over: [240, 80, 350],
  spark: [1100, 2200, 180],
  nova: [100, 600, 280],
  beam: [260, 2100, 260],
  magnet: [130, 390, 280],
  echo: [660, 660, 360],
  guardian: [100, 200, 350],
};
export function cueGain(volume: number, muted: boolean): number {
  return muted || !Number.isFinite(volume) ? 0 : Math.max(0, Math.min(1, volume)) * 0.5;
}
export function cuePitch(wave: number, random: number): number {
  return (
    2 ** (Math.max(0, Math.min(5, wave - 1)) / 12) *
    (0.97 + Math.max(0, Math.min(1, random)) * 0.06)
  );
}
export class CueScheduler {
  unlocked = false;
  paused = false;
  private last = new Map<Cue, number>();
  private ends: number[] = [];
  gesture(): void {
    this.unlocked = true;
  }
  reset(): void {
    this.unlocked = false;
    this.ends = [];
    this.last.clear();
  }
  schedule(
    cue: Cue,
    now: number,
    sound: { volume: number; muted: boolean },
  ): { gain: number; duration: number } | null {
    const gain = cueGain(sound.volume, sound.muted);
    if (!this.unlocked || this.paused || !gain || now - (this.last.get(cue) ?? -Infinity) < 40)
      return null;
    this.ends = this.ends.filter((end) => end > now);
    if (this.ends.length >= 4) return null;
    const duration = tones[cue][2];
    this.last.set(cue, now);
    this.ends.push(now + duration);
    return { gain, duration };
  }
}
/** One context, created only by a trusted gesture; returning to the tab never resumes it. */
export class Sound {
  readonly scheduler = new CueScheduler();
  private context?: AudioContext;
  private master?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private sources = new Set<AudioScheduledSourceNode>();
  private musicGain?: GainNode;
  private musicBuffer?: AudioBuffer;
  private musicData?: Promise<ArrayBuffer | undefined>;
  private musicRendering = false;
  private musicSource: AudioBufferSourceNode | undefined;
  musicPreparationMs = 0;
  get musicReady(): boolean {
    return !!this.musicBuffer;
  }
  get musicPlaying(): boolean {
    return (
      !!this.musicSource &&
      !this.scheduler.paused &&
      this.context?.state === 'running' &&
      !this.preferences.value.music.muted &&
      this.preferences.value.music.volume > 0
    );
  }
  cuesPlayed = 0;
  constructor(private readonly preferences: Preferences) {}
  gesture = (event: Event): void => {
    if (!event.isTrusted || document.hidden) return;
    this.scheduler.gesture();
    try {
      this.context ??= new AudioContext();
      if (!this.master) {
        this.master = this.context.createGain();
        this.master.connect(this.context.destination);
      }
      this.volume();
      if (!this.noiseBuffer) {
        this.noiseBuffer = this.context.createBuffer(
          1,
          Math.ceil(this.context.sampleRate * 0.4),
          this.context.sampleRate,
        );
        const samples = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * 0.2;
      }
      if (this.context.state === 'suspended')
        void this.context
          .resume()
          .then(() => this.startMusic())
          .catch(() => {});
      else this.startMusic();
    } catch {
      /* Sound is optional on browsers without WebAudio. */
    }
  };
  attach(): void {
    if (!this.preferences.value.music.muted && this.preferences.value.music.volume)
      this.musicData = fetchMusic().catch(() => undefined);
    document.addEventListener('pointerdown', this.gesture, true);
    document.addEventListener('keydown', this.gesture, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause(true);
    });
    document.addEventListener('change', () => queueMicrotask(() => this.volume()));
    document.addEventListener('input', () => queueMicrotask(() => this.volume()));
  }
  volume(): void {
    if (this.preferences.value.music.muted || !this.preferences.value.music.volume)
      this.stopMusic();
    if (this.musicGain && this.context) {
      this.musicGain.gain.cancelScheduledValues(this.context.currentTime);
      this.musicGain.gain.setValueAtTime(
        this.preferences.value.music.muted ? 0 : this.preferences.value.music.volume * 0.45,
        this.context.currentTime,
      );
    }
    if (this.master && this.context)
      this.master.gain.setValueAtTime(
        cueGain(this.preferences.value.sound.volume, this.preferences.value.sound.muted),
        this.context.currentTime,
      );
    this.startMusic();
  }
  private startMusic(): void {
    const context = this.context;
    if (
      !context ||
      context.state !== 'running' ||
      this.musicSource ||
      document.hidden ||
      this.scheduler.paused ||
      !this.scheduler.unlocked ||
      this.preferences.value.music.muted ||
      !this.preferences.value.music.volume
    )
      return;
    if (!this.musicBuffer) {
      if (!this.musicRendering) {
        this.musicRendering = true;
        const started = performance.now();
        void loadMusic(context, this.musicData)
          .then((buffer) => {
            this.musicBuffer = buffer;
            this.musicPreparationMs = performance.now() - started;
            this.startMusic();
          })
          .catch(() => {})
          .finally(() => {
            this.musicRendering = false;
          });
      }
      return;
    }
    if (!this.musicGain) {
      this.musicGain = context.createGain();
      this.musicGain.connect(context.destination);
    }
    const source = context.createBufferSource();
    source.buffer = this.musicBuffer;
    source.loop = true;
    source.connect(this.musicGain);
    source.start();
    this.musicSource = source;
    this.volume();
  }
  pause(value: boolean): void {
    this.scheduler.paused = value;
    if (value) {
      this.stopMusic();
      this.scheduler.reset();
      for (const source of this.sources) {
        try {
          source.stop();
        } catch {
          /* Already ended. */
        }
      }
      this.sources.clear();
      if (this.context?.state === 'running') void this.context.suspend().catch(() => {});
    } else if (this.scheduler.unlocked && !document.hidden) {
      if (this.context?.state === 'suspended')
        void this.context
          .resume()
          .then(() => this.startMusic())
          .catch(() => {});
      else this.startMusic();
    }
  }
  private stopMusic(): void {
    this.musicSource?.stop();
    this.musicSource?.disconnect();
    this.musicSource = undefined;
  }
  play(cue: Cue, wave = 1): void {
    const context = this.context,
      master = this.master;
    if (!context || !master || context.state !== 'running' || document.hidden) return;
    const scheduled = this.scheduler.schedule(cue, performance.now(), this.preferences.value.sound);
    if (!scheduled) return;
    this.volume();
    this.cuesPlayed++;
    if (this.musicGain) {
      const gain = this.preferences.value.music.muted
        ? 0
        : this.preferences.value.music.volume * 0.45;
      this.musicGain.gain.cancelScheduledValues(context.currentTime);
      this.musicGain.gain.setValueAtTime(gain * 0.35, context.currentTime);
      this.musicGain.gain.linearRampToValueAtTime(gain, context.currentTime + 0.35);
    }
    const [from, to] = tones[cue],
      start = context.currentTime,
      end = start + scheduled.duration / 1000;
    const pitch = cuePitch(
      ['cascade', 'clear', 'select', 'slide'].includes(cue) ? wave : 1,
      Math.random(),
    );
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.16, start + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.001, end);
    envelope.connect(master);
    const sources: AudioScheduledSourceNode[] = [];
    for (const harmonic of [1, 2]) {
      const oscillator = context.createOscillator();
      oscillator.type = harmonic === 1 ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(from * pitch * harmonic, start);
      oscillator.frequency.exponentialRampToValueAtTime(to * pitch * harmonic, end);
      oscillator.connect(envelope);
      sources.push(oscillator);
    }
    const noise = context.createBufferSource();
    noise.buffer = this.noiseBuffer ?? null;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cue === 'land' ? 300 : 2200;
    filter.Q.value = 0.8;
    noise.connect(filter);
    filter.connect(envelope);
    sources.push(noise);
    // Echo's second attack is part of the same bounded voice, with no delayed JS callback.
    if (cue === 'echo') {
      envelope.gain.setValueAtTime(0.04, start + 0.18);
      envelope.gain.exponentialRampToValueAtTime(0.001, end);
    }
    let remaining = sources.length;
    for (const source of sources) {
      this.sources.add(source);
      source.onended = () => {
        source.disconnect();
        this.sources.delete(source);
        if (--remaining === 0) {
          filter.disconnect();
          envelope.disconnect();
        }
      };
      source.start(start);
      source.stop(end);
    }
  }
}
