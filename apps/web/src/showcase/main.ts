import '@fontsource-variable/manrope';
import '../style.css';
import './showcase.css';
import * as Phaser from 'phaser';
import { Preferences } from '../settings';
import { Sound } from '../audio/sound';
import { ConceptScene, CONCEPTS, type SpecialName } from './scene';
const preferences = new Preferences(
  { getItem: (key) => localStorage.getItem(key), setItem: () => {} },
  matchMedia('(prefers-reduced-motion: reduce)').matches,
);
const sound = new Sound(preferences);
sound.attach();
const root = document.querySelector('#concepts');
if (!root) throw Error('Missing concept gallery');
root.innerHTML = `<main class="concept-gallery"><header class="concept-heading"><a href="/">&#9671; PRISMLINE</a><p class="eyebrow">THE JEWEL LAB</p><h1>Six sparks of possibility.</h1><p>Concept preview &mdash; not in gameplay</p><p class="concept-note">An exploration of light, motion and sound. Uses your game's presentation preferences.</p><button id="play-all" class="primary">Play all</button><span id="concept-status" role="status" aria-live="polite"></span></header><div class="concept-grid">${CONCEPTS.map((c) => `<section class="concept-card" aria-label="${c.name}"><div id="stage-${c.id}" class="concept-stage" aria-hidden="true"></div><div class="concept-caption"><div><h2>${c.name}</h2><p>${c.description}</p></div><button class="quiet" data-effect="${c.id}" aria-label="Play ${c.name}">Play <span aria-hidden="true">&#9655;</span></button></div></section>`).join('')}</div></main>`;
const scenes = new Map<SpecialName, ConceptScene>();
for (const concept of CONCEPTS) {
  const scene = new ConceptScene(concept.id, preferences, sound);
  scenes.set(concept.id, scene);
  new Phaser.Game({
    type: Phaser.CANVAS,
    parent: `stage-${concept.id}`,
    width: 320,
    height: 220,
    backgroundColor: '#101f2b',
    banner: false,
    autoFocus: false,
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false },
    scene: [scene],
  });
}
let batch = false;
async function play(name: SpecialName): Promise<void> {
  const scene = scenes.get(name);
  if (!scene) throw Error(`Unknown concept: ${name}`);
  await scene.play();
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-effect]'))
  button.addEventListener('click', () => {
    const name = button.dataset.effect as SpecialName;
    void play(name);
  });
document.querySelector('#play-all')?.addEventListener('click', () => {
  if (batch) return;
  batch = true;
  void (async () => {
    try {
      for (const concept of CONCEPTS) await play(concept.id);
    } finally {
      batch = false;
    }
  })();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    for (const scene of scenes.values()) scene.cancel();
    sound.pause(true);
  } else sound.pause(false);
});
if (import.meta.env.DEV)
  Object.assign(window, {
    __showcase: {
      play,
      capture: (name: SpecialName) => {
        const scene = scenes.get(name);
        if (scene) scene.capture = true;
      },
      held: (name: SpecialName) => scenes.get(name)?.captureHeld,
      resume: (name: SpecialName) => scenes.get(name)?.resume(),
      ready: () => [...scenes.values()].every((scene) => scene.ready),
      busy: () => batch || [...scenes.values()].some((scene) => scene.busy),
    },
  });
