import type { AnimationProfile } from './fx/timing';
export const PREFS_KEY = 'prismline.prefs.v1';
export interface PresentationPreferences {
  animation: AnimationProfile;
  effects: 'full' | 'reduced';
  music: { volume: number; muted: boolean };
  sound: { volume: number; muted: boolean };
  /** Short buzzes on phones when a special fires. */
  vibration: boolean;
}
interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): unknown;
}
export class Preferences {
  value: PresentationPreferences;
  constructor(
    private readonly store: Store,
    reduced: boolean,
  ) {
    this.value = {
      animation: reduced ? 'reduced' : 'normal',
      effects: 'full',
      music: { volume: 0.35, muted: false },
      sound: { volume: 0.5, muted: false },
      vibration: true,
    };
    try {
      const raw: unknown = JSON.parse(store.getItem(PREFS_KEY) ?? 'null');
      if (raw && typeof raw === 'object') {
        if (
          'animation' in raw &&
          (raw.animation === 'normal' || raw.animation === 'turbo' || raw.animation === 'reduced')
        )
          this.value.animation = raw.animation;
        if ('effects' in raw && (raw.effects === 'full' || raw.effects === 'reduced'))
          this.value.effects = raw.effects;
        if ('vibration' in raw && typeof raw.vibration === 'boolean')
          this.value.vibration = raw.vibration;
        if ('music' in raw && raw.music && typeof raw.music === 'object') {
          const m = raw.music;
          if ('volume' in m && typeof m.volume === 'number' && Number.isFinite(m.volume))
            this.value.music.volume = Math.max(0, Math.min(1, m.volume));
          if ('muted' in m && typeof m.muted === 'boolean') this.value.music.muted = m.muted;
        }
        if ('sound' in raw && raw.sound && typeof raw.sound === 'object') {
          const s = raw.sound;
          if ('volume' in s && typeof s.volume === 'number' && Number.isFinite(s.volume))
            this.value.sound.volume = Math.max(0, Math.min(1, s.volume));
          if ('muted' in s && typeof s.muted === 'boolean') this.value.sound.muted = s.muted;
        }
      }
    } catch {
      /* Preferences must never prevent play. */
    }
  }
  set(patch: Partial<PresentationPreferences>): void {
    this.value = { ...this.value, ...patch };
    try {
      this.store.setItem(PREFS_KEY, JSON.stringify(this.value));
    } catch {
      /* Session-only preferences. */
    }
  }
}
