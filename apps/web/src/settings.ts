import type { AnimationProfile } from './fx/timing';
export const PREFS_KEY = 'prismline.prefs.v1';
export interface PresentationPreferences {
  animation: AnimationProfile;
  effects: 'full' | 'reduced';
  sound: { volume: number; muted: boolean };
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
      sound: { volume: 0.5, muted: false },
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
