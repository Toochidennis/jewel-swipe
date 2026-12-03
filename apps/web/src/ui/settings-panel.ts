import { TIMING } from '../fx/timing';
import { Preferences } from '../settings';
export function settingsPanel(preferences: Preferences, pause: (value: boolean) => void): void {
  const dialog = document.querySelector<HTMLDialogElement>('#settings-dialog');
  if (!dialog) return;
  const speed = dialog.querySelector<HTMLSelectElement>('#animation');
  const effects = dialog.querySelector<HTMLSelectElement>('#effects');
  const volume = dialog.querySelector<HTMLInputElement>('#volume');
  const musicVolume = dialog.querySelector<HTMLInputElement>('#music-volume');
  const musicMuted = dialog.querySelector<HTMLInputElement>('#music-muted');
  const muted = dialog.querySelector<HTMLInputElement>('#muted');
  const vibration = dialog.querySelector<HTMLInputElement>('#vibration');
  if (!speed || !effects || !volume || !muted) return;
  speed.value = preferences.value.animation;
  effects.value = preferences.value.effects;
  volume.value = String(preferences.value.sound.volume);
  muted.checked = preferences.value.sound.muted;
  if (musicVolume) musicVolume.value = String(preferences.value.music.volume);
  if (musicMuted) musicMuted.checked = preferences.value.music.muted;
  if (vibration) vibration.checked = preferences.value.vibration;
  document.querySelector('#settings')?.addEventListener('click', () => {
    pause(true);
    dialog.showModal();
  });
  const save = () => {
    const animation =
      speed.value === 'turbo' ? 'turbo' : speed.value === 'reduced' ? 'reduced' : 'normal';
    preferences.set({
      animation,
      effects: effects.value === 'reduced' ? 'reduced' : 'full',
      sound: { volume: Number(volume.value), muted: muted.checked },
      music: { volume: Number(musicVolume?.value ?? 0.35), muted: musicMuted?.checked ?? false },
      vibration: vibration?.checked ?? true,
    });
    document.documentElement.dataset.motion = animation;
  };
  dialog.addEventListener('change', save);
  volume.addEventListener('input', save);
  musicVolume?.addEventListener('input', save);
  const close = () => {
    dialog.close();
    pause(false);
  };
  dialog.querySelector('#settings-close')?.addEventListener('click', close);
  dialog.addEventListener('cancel', () => pause(false));
}
const numberGeneration = new WeakMap<HTMLElement, number>();
export function settleNumber(node: HTMLElement, value: number): void {
  numberGeneration.set(node, (numberGeneration.get(node) ?? 0) + 1);
  node.dataset.value = String(value);
  node.textContent = value.toLocaleString();
}
/** DOM animation duration also comes from the shared presentation clock. */
export function animateNumber(node: HTMLElement, value: number, preferences: Preferences): void {
  const from = Number(node.dataset.value ?? node.textContent?.replaceAll(',', '') ?? 0);
  if (from === value) return;
  node.dataset.value = String(value);
  const duration = TIMING[preferences.value.animation].score;
  node.getAnimations().forEach((a) => a.cancel());
  if (!duration) {
    node.textContent = value.toLocaleString();
    return;
  }
  const generation = (numberGeneration.get(node) ?? 0) + 1;
  numberGeneration.set(node, generation);
  const started = performance.now();
  const draw = (time: number) => {
    if (node.dataset.value !== String(value) || numberGeneration.get(node) !== generation) return;
    const p = Math.min(1, (time - started) / duration);
    node.textContent = Math.round(from + (value - from) * (1 - (1 - p) ** 3)).toLocaleString();
    if (p < 1) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
