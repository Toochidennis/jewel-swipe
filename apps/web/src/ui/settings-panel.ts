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
/** Scores read in full up to a million, then compactly ("1.25M"), so they always fit. */
export function formatScore(value: number): string {
  return value < 1_000_000
    ? value.toLocaleString()
    : new Intl.NumberFormat(undefined, {
        notation: 'compact',
        maximumFractionDigits: value < 10_000_000 ? 2 : 1,
      }).format(value);
}
/** Shrinks a number's font until it fits its box; never grows it past the stylesheet size. */
export function fitNumber(node: HTMLElement): void {
  node.style.fontSize = '';
  const room = node.parentElement?.clientWidth ?? 0;
  const need = node.scrollWidth;
  if (!room || need <= room) return;
  const size = parseFloat(getComputedStyle(node).fontSize);
  node.style.fontSize = `${Math.floor((size * room) / need)}px`;
}
/** Writes a score and keeps it inside its box. */
export function showNumber(node: HTMLElement, value: number): void {
  node.textContent = formatScore(value);
  fitNumber(node);
}
export function settleNumber(node: HTMLElement, value: number): void {
  numberGeneration.set(node, (numberGeneration.get(node) ?? 0) + 1);
  node.dataset.value = String(value);
  showNumber(node, value);
}
/** DOM animation duration also comes from the shared presentation clock. */
export function animateNumber(node: HTMLElement, value: number, preferences: Preferences): void {
  const from = Number(node.dataset.value ?? node.textContent?.replaceAll(',', '') ?? 0);
  if (from === value) return;
  node.dataset.value = String(value);
  const duration = TIMING[preferences.value.animation].score;
  node.getAnimations().forEach((a) => a.cancel());
  if (!duration) {
    showNumber(node, value);
    return;
  }
  const generation = (numberGeneration.get(node) ?? 0) + 1;
  numberGeneration.set(node, generation);
  const started = performance.now();
  const draw = (time: number) => {
    if (node.dataset.value !== String(value) || numberGeneration.get(node) !== generation) return;
    const p = Math.min(1, (time - started) / duration);
    showNumber(node, Math.round(from + (value - from) * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
