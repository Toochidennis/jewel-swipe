import { Sound } from '../audio/sound';
import { Preferences } from '../settings';
import { TIMING } from '../fx/timing';
import {
  settingsPanel,
  animateNumber,
  settleNumber,
  showNumber,
  formatScore,
  fitNumber,
} from '../ui/settings-panel';
import type { BarSelection } from './selection';
import type { GameState } from '@prismline/game-contracts';
import type { RowDefinition, SpecialKind } from '@prismline/game-contracts';
import { unlockedKinds, unlockRows } from '@prismline/game-engine';
import { SPECIAL_ART } from '../art/specials';
import type { GameSession } from './session';
import type { PlayScene } from './scene';
import type { AdsBridge } from '../ads/bridge';
function element<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing interface element: ${selector}`);
  return node;
}
/** Accessible DOM chrome; canvas contains only presentation and drag gestures. */
export class GameShell {
  readonly preferences = new Preferences(
    {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    },
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  readonly sound = new Sound(this.preferences);
  readonly surface: HTMLElement;
  private readonly score: HTMLElement;
  private readonly level: HTMLElement;
  private readonly bestLabel: HTMLElement;
  private readonly advance: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly confirm: HTMLDialogElement;
  private best = 0;
  private lastOver = false;
  /** The run that beat the stored best; a tie is not a new best. */
  private recordRun: string | null = null;
  private readonly unlocked = new Set<SpecialKind>();
  private readonly encountered = new Set<SpecialKind>();
  private readonly encounterQueue: SpecialKind[] = [];
  constructor(
    private readonly session: GameSession,
    private readonly nextSeed: () => number,
    private readonly ads: AdsBridge | null = null,
  ) {
    element('#app').innerHTML = `
      <main class="atelier" aria-label="Prismline puzzle game">
        <header class="masthead"><span class="wordmark">PRISMLINE</span></header>
        <section class="hud" aria-label="Run statistics">
          <button id="pause" class="icon-button" type="button" aria-label="Pause" title="Pause"><span aria-hidden="true">&#10074;&#10074;</span></button>
          <div class="score-stat"><span class="label">SCORE</span><output id="score">0</output></div>
          <div class="level-stat" aria-label="Player Level"><span class="level-emblem" aria-hidden="true"><i></i></span><span class="level-caption">Player Lv. <output id="level">1</output></span><progress id="level-progress" aria-label="Progress to next Player Level" max="10" value="0"></progress><span id="level-refill" aria-hidden="true"></span></div>
          <div class="best-stat"><span class="label"><span aria-hidden="true">&#9819;</span> BEST</span><output id="best">0</output></div>
          <button id="settings" class="icon-button" aria-label="Settings" title="Settings">&#9881;</button>
        </section>
        <div class="play-area">
          <output id="guardian-shield" aria-label="Guardian shield empty" data-charged="false"><svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 2 22 6 20 18 12 26 4 18 2 6Z"/><path d="m7 13 4 4 7-8"/></svg></output>
          <div id="special-notices"><output id="unlock-notice" role="status"></output><aside id="encounter-card" aria-label="First special encounter" hidden><strong id="encounter-name"></strong><p id="encounter-description"></p><button id="encounter-close" class="quiet" type="button">Got it</button></aside></div>
          <div id="game-surface" tabindex="0" role="group" aria-label="Puzzle board. Use arrow keys to choose a bar, Enter to select. Tap or drag jewels horizontally.">
            <div class="preview-label"><span>NEXT</span></div>
          </div>
          <section id="deadlock-prompt" class="deadlock-prompt" aria-label="No available slides" hidden>
            <p>No blocks can slide.<br />Advance the next row to continue.</p>
            <button id="advance" class="primary" type="button" hidden>Advance row <span aria-hidden="true">&#8593;</span></button>
            <p id="advance-note" class="consequence" hidden>Raises the board and inserts the next row. Top row occupied ends the run.</p>
          </section>
          <section id="game-over" class="game-over" aria-labelledby="over-title" hidden>
            <div class="over-panel"><span class="label over-label">GAME OVER</span><h1 id="over-title">Top row occupied</h1><div class="final-stats"><div class="final-score-stat"><span class="label">SCORE</span><strong id="final-score">0</strong><span id="new-best" class="new-best" hidden>NEW BEST!</span></div><div><span class="label">BEST</span><strong id="final-best">0</strong></div></div><button id="revive" class="primary revive" type="button" hidden><svg class="reward-video-icon" viewBox="0 0 32 26" role="img" aria-label="Rewarded video"><rect x="1.5" y="3" width="28" height="20" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m11 8 8 5-8 5Z" fill="currentColor"/><rect x="18" y="0" width="14" height="9" rx="2.5" fill="currentColor"/></svg><span>Continue</span></button><button id="retry" class="primary" type="button">Play again</button></div>
          </section>
          <span id="level-beam" class="level-beam" aria-hidden="true"></span><span id="level-banner" class="level-banner" aria-hidden="true"></span><span id="loss-title" class="loss-title" aria-hidden="true">TOP REACHED</span><span id="combo" class="combo" aria-hidden="true"></span><span id="reward" class="reward" aria-hidden="true"></span>
        </div>
        <footer class="guidance"><div id="selection-controls" role="group" aria-label="Selected bar controls" hidden><button id="left" class="quiet" type="button">&#9664; Left</button><button id="right" class="quiet" type="button">Right &#9654;</button><button id="commit" class="primary" type="button">Confirm</button><button id="cancel" class="quiet" type="button">Cancel</button></div><p id="status" role="status" aria-live="polite">Slide a jewel. Let gravity make room.</p></footer>
        <dialog id="pause-dialog" aria-labelledby="pause-title"><h2 id="pause-title">Paused</h2><button id="new-game" class="quiet" type="button">New game</button><p>Your run is saved.</p><div class="dialog-actions"><button id="resume" class="primary" type="button">Resume</button><button id="pause-restart" class="quiet" type="button">Restart</button></div></dialog><dialog id="restart-dialog" aria-labelledby="restart-title"><h2 id="restart-title">Start a new game?</h2><p>Your current run will be replaced.</p><div class="dialog-actions"><button id="keep-playing" class="quiet" type="button">Keep playing</button><button id="restart" class="primary" type="button">New game</button></div></dialog>
        <dialog id="settings-dialog" aria-labelledby="settings-title"><h2 id="settings-title">Settings</h2><label for="animation">Animation speed</label><select id="animation"><option value="normal">Normal</option><option value="turbo">Turbo</option><option value="reduced">Reduced motion</option></select><label for="effects">Effects</label><select id="effects"><option value="full">Full</option><option value="reduced">Reduced</option></select><label for="volume">SFX volume</label><input id="volume" aria-label="Sound volume" type="range" min="0" max="1" step="0.05"><label class="mute"><input id="muted" type="checkbox"> Mute sound</label><label for="music-volume">Music volume</label><input id="music-volume" type="range" min="0" max="1" step="0.05"><label class="mute"><input id="music-muted" type="checkbox"> Mute music</label><label class="mute"><input id="vibration" type="checkbox"> Vibration</label><button id="settings-close" class="primary">Done</button></dialog>
      </main>`;
    const stars = document.createElement('div');
    stars.className = 'cosmic-stars';
    stars.setAttribute('aria-hidden', 'true');
    stars.innerHTML = Array.from(
      { length: 62 },
      (_, i) =>
        `<i style="left:${(i * 47.31) % 100}%;top:${(i * 29.17) % 100}%;animation-delay:-${i % 7}s;opacity:${0.3 + (i % 5) / 8};width:${i % 9 === 0 ? 3 : 1.5}px;height:${i % 9 === 0 ? 3 : 1.5}px"></i>`,
    ).join('');
    document.body.prepend(stars);
    const horizon = document.createElement('div');
    horizon.className = 'cosmic-horizon';
    horizon.setAttribute('aria-hidden', 'true');
    horizon.innerHTML = `<svg viewBox="0 0 1440 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="ridge-far" x2="0" y2="1"><stop stop-color="#a975cb" stop-opacity=".3"/><stop offset="1" stop-color="#54326f" stop-opacity=".15"/></linearGradient><linearGradient id="ridge-near" x2="0" y2="1"><stop stop-color="#301843" stop-opacity=".65"/><stop offset="1" stop-color="#1e1237" stop-opacity=".9"/></linearGradient></defs><path d="M0 120 C95 72 115 142 210 117 S340 29 420 63 S540 130 625 96 S735 35 815 72 S930 146 1040 88 S1180 18 1270 57 S1370 108 1440 60 V260 H0Z" fill="url(#ridge-far)" stroke="#dca7ee" stroke-opacity=".12"/><path d="M0 155 C110 103 169 172 260 155 S390 88 480 133 S600 195 710 156 S840 100 950 146 S1090 185 1190 127 S1360 87 1440 116 V260 H0Z" fill="#512a6c" opacity=".4"/><path d="M0 163 C80 145 115 193 195 201 S320 178 395 212 S530 247 630 233 S760 201 855 223 S1010 251 1130 213 S1290 169 1440 200 V260 H0Z" fill="url(#ridge-near)"/></svg>`;
    document.body.prepend(horizon);
    this.surface = element('#game-surface');
    this.score = element('#score');
    this.level = element('#level');
    this.bestLabel = element('#best');
    // A narrower screen can leave a total too wide for its box; refit on resize.
    window.addEventListener('resize', () => {
      for (const node of [
        this.score,
        this.bestLabel,
        element('#final-score'),
        element('#final-best'),
      ])
        fitNumber(node);
    });
    this.advance = element('#advance');
    this.status = element('#status');
    this.overlay = element('#game-over');
    this.confirm = element('#restart-dialog');
    try {
      const known: unknown = JSON.parse(
        localStorage.getItem('prismline.specials.seen.v1') ?? 'null',
      );
      if (known && typeof known === 'object') {
        for (const kind of Object.keys(SPECIAL_ART) as SpecialKind[]) {
          if ('unlocked' in known && Array.isArray(known.unlocked) && known.unlocked.includes(kind))
            this.unlocked.add(kind);
          if (
            'encountered' in known &&
            Array.isArray(known.encountered) &&
            known.encountered.includes(kind)
          )
            this.encountered.add(kind);
        }
      }
    } catch {
      /* Discovery is still available without storage. */
    }
    element('#encounter-close').addEventListener('click', () => {
      this.encounterQueue.shift();
      this.showEncounter();
    });
    try {
      const saved = Number(localStorage.getItem('prismline.best.v1'));
      if (Number.isSafeInteger(saved) && saved >= 0) this.best = saved;
    } catch {
      /* Storage may be disabled. */
    }
    this.update(session.state, false);
    this.encounter(session.state.nextRow);
    if (session.notice) this.message(session.notice);
  }
  attach(scene: PlayScene): void {
    this.sound.attach();
    document.documentElement.dataset.motion = this.preferences.value.animation;
    settingsPanel(this.preferences, (value) => scene.setPaused(value));
    const restart = () => {
      this.ads?.newRun();
      this.confirm.close();
      element<HTMLDialogElement>('#pause-dialog').close();
      scene.setPaused(false);
      scene.interrupt();
      this.session.notice = '';
      this.session.newRun(this.nextSeed());
      scene.reconcile();
      this.message('A fresh start. Slide a jewel to begin.');
      this.surface.focus({ preventScroll: true });
    };
    const pauseDialog = element<HTMLDialogElement>('#pause-dialog');
    const pause = () => {
      if (
        this.confirm.open ||
        pauseDialog.open ||
        element<HTMLDialogElement>('#settings-dialog').open
      )
        return;
      scene.setPaused(true);
      pauseDialog.showModal();
    };
    const resume = () => {
      pauseDialog.close();
      scene.setPaused(false);
      this.surface.focus({ preventScroll: true });
    };
    const requestRestart = () => {
      scene.setPaused(true);
      pauseDialog.close();
      this.confirm.showModal();
    };
    element('#new-game').addEventListener('click', requestRestart);
    element('#pause').addEventListener('click', pause);
    element('#resume').addEventListener('click', resume);
    element('#pause-restart').addEventListener('click', requestRestart);
    pauseDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      resume();
    });
    this.confirm.addEventListener('cancel', () => {
      scene.setPaused(false);
    });
    element('#left').addEventListener('click', () => scene.stepSelection(-1));
    element('#right').addEventListener('click', () => scene.stepSelection(1));
    element('#commit').addEventListener('click', () => scene.confirmSelection());
    element('#cancel').addEventListener('click', () => {
      scene.cancelSelection();
      this.surface.focus({ preventScroll: true });
    });
    element('#keep-playing').addEventListener('click', () => {
      this.confirm.close();
      scene.setPaused(false);
      this.surface.focus();
    });
    element('#restart').addEventListener('click', restart);
    element('#retry').addEventListener('click', () => {
      // CR-005 §4: the host may show an interstitial first; the run starts on any result.
      if (this.ads?.requestBreak(() => restart())) {
        this.update(this.session.state, this.session.isBusy);
        this.message('Getting your game ready…');
      } else restart();
    });
    element('#revive').addEventListener('click', () => {
      const state = this.session.state;
      if (this.ads?.requestRevive({ runId: state.runId, turnNumber: state.turnNumber })) {
        this.update(state, this.session.isBusy);
        this.message('Collecting…');
      }
    });
    if (this.ads) {
      const ads = this.ads;
      ads.onEarned = (ticket) => {
        const state = this.session.state;
        if (
          state.runId !== ticket.runId ||
          state.turnNumber !== ticket.turnNumber ||
          state.phase !== 'GAME_OVER' ||
          state.revived === true ||
          ads.breakPending
        )
          return 'ignored';
        if (this.session.isBusy) return 'defer';
        const result = this.session.revive();
        // While a dialog has the scene paused, show the revived board without animation.
        if (scene.paused) scene.interrupt();
        else void scene.play(result);
        this.message('Second chance! Top rows cleared.');
        return 'applied';
      };
      // After the change listener has refreshed the panel.
      ads.onNotEarned = () => queueMicrotask(() => this.message('Collection not completed.'));
      ads.onChange(() => this.update(this.session.state, this.session.isBusy));
    }
    this.advance.addEventListener('click', () => {
      if (!scene.paused) void scene.play(this.session.advance());
    });
    document.addEventListener('visibilitychange', () => {
      // A fullscreen ad hides the page: no Pause dialog over Game Over or a pending ad (CR-005 §4).
      const quiet =
        this.session.state.phase === 'GAME_OVER' || !!this.ads?.waiting || !!this.ads?.breakPending;
      if (document.hidden) {
        if (!quiet) pause();
      } else if (!scene.paused) this.sound.pause(false);
    });
    document.addEventListener('keydown', (event) => {
      if (
        this.confirm.open ||
        pauseDialog.open ||
        element<HTMLDialogElement>('#settings-dialog').open
      )
        return;
      if (event.key === 'Escape' && scene.hasSelection) {
        event.preventDefault();
        scene.cancelSelection();
      } else if (event.key.toLowerCase() === 'p' || event.key === 'Escape') {
        event.preventDefault();
        pause();
      } else if (
        (event.target === this.surface || event.target === document.body) &&
        scene.keyboard(event.key)
      ) {
        event.preventDefault();
      }
    });
  }
  update(state: GameState, busy: boolean): void {
    if (!busy) {
      this.setScore(state.score);
      this.syncProfile(false);
      this.setGuardian(state.guardianCharges);
      this.discover(state);
    }
    const deadlocked = !busy && state.phase === 'READY' && this.session.legalMoves().length === 0;
    this.advance.hidden = !deadlocked;
    this.advance.disabled = !deadlocked;
    element('#deadlock-prompt').hidden = !deadlocked;
    element('#advance-note').hidden = !deadlocked;
    this.surface.setAttribute('aria-busy', String(busy));
    const over = !busy && state.phase === 'GAME_OVER';
    this.overlay.hidden = !over;
    const ads = this.ads;
    const revive = element<HTMLButtonElement>('#revive');
    revive.hidden = !(
      over &&
      ads?.reviveAvailable &&
      state.revived !== true &&
      !ads.waiting &&
      !ads.breakPending
    );
    element<HTMLButtonElement>('#retry').disabled = !!ads && (ads.waiting || ads.breakPending);
    if (over) animateNumber(element('#final-score'), state.score, this.preferences);
    showNumber(element('#final-best'), this.best);
    element('#new-best').hidden = !(over && this.recordRun === state.runId);
    this.message(
      busy
        ? 'Settling…'
        : over
          ? 'Run complete. Top row occupied.'
          : deadlocked
            ? 'No blocks can slide. Advance the next row to continue.'
            : (state.turnNumber === 0 && this.session.notice) ||
              'Slide a jewel. Let gravity make room.',
    );
    if (over && !this.lastOver) {
      element<HTMLButtonElement>(revive.hidden ? '#retry' : '#revive').focus({
        preventScroll: true,
      });
      const duration = TIMING[this.preferences.value.animation].over;
      if (duration)
        element('#retry').animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration },
        );
    }
    this.lastOver = over;
    // After rendering, so a deferred revive never races this update.
    if (!busy && this.ads) queueMicrotask(() => this.ads?.retryDeferred());
  }
  selectionChanged(selection: BarSelection): void {
    element('#selection-controls').hidden = !selection.bar;
    this.status.classList.toggle('sr-only', !!selection.bar);
    if (!selection.bar) return;
    element<HTMLButtonElement>('#left').disabled = !selection.targets.some((x) => x < selection.x);
    element<HTMLButtonElement>('#right').disabled = !selection.targets.some((x) => x > selection.x);
    element<HTMLButtonElement>('#commit').disabled = !selection.targets.includes(selection.x);
    this.message(selection.announcement());
  }
  setScore(score: number): void {
    animateNumber(this.score, score, this.preferences);
    if (score > this.best) {
      this.best = score;
      this.recordRun = this.session.state.runId;
      try {
        localStorage.setItem('prismline.best.v1', String(this.best));
      } catch {
        /* Play on. */
      }
    }
    showNumber(this.bestLabel, this.best);
  }
  settleMotion(): void {
    for (const selector of [
      '#reward',
      '#combo',
      '#level',
      '#retry',
      '#level-banner',
      '#level-beam',
      '#level-refill',
      '.level-emblem',
      '#loss-title',
    ])
      element(selector)
        .getAnimations()
        .forEach((a) => a.cancel());
    settleNumber(this.score, this.session.state.score);
    settleNumber(element('#final-score'), this.session.state.score);
  }
  message(text: string): void {
    this.status.textContent = text;
  }
  syncProfile(celebrate = true): void {
    this.levelChanged(this.session.profile.level, celebrate);
    element<HTMLProgressElement>('#level-progress').value =
      this.session.profile.value.lifetimeRows % 10;
  }
  setGuardian(charges: number): void {
    const shield = element('#guardian-shield');
    shield.dataset.charged = String(charges > 0);
    shield.setAttribute('aria-label', `Guardian shield ${charges ? 'charged' : 'empty'}`);
  }
  private saveDiscovery(): void {
    try {
      localStorage.setItem(
        'prismline.specials.seen.v1',
        JSON.stringify({ unlocked: [...this.unlocked], encountered: [...this.encountered] }),
      );
    } catch {
      /* Cosmetic discovery never blocks a run. */
    }
  }
  private discover(state: GameState): void {
    const added = unlockedKinds(unlockRows(state)).filter((kind) => !this.unlocked.has(kind));
    if (!added.length) return;
    for (const kind of added) this.unlocked.add(kind);
    const notice = element('#unlock-notice');
    notice.textContent = `New type unlocked · ${added.map((kind) => kind[0]?.toUpperCase() + kind.slice(1)).join(', ')}`;
    notice.getAnimations().forEach((a) => a.cancel());
    notice.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }],
      { duration: 4200, fill: 'forwards' },
    );
    this.saveDiscovery();
  }
  encounter(row: RowDefinition | null): void {
    for (const bar of row?.bars ?? []) {
      if (!bar.special || this.encountered.has(bar.special)) continue;
      this.encountered.add(bar.special);
      this.encounterQueue.push(bar.special);
    }
    this.showEncounter();
    this.saveDiscovery();
  }
  private showEncounter(): void {
    const kind = this.encounterQueue[0];
    element('#encounter-card').hidden = !kind;
    if (!kind) return;
    element('#encounter-name').textContent = `Meet ${kind[0]?.toUpperCase()}${kind.slice(1)}`;
    element('#encounter-description').textContent = SPECIAL_ART[kind].description;
  }
  levelChanged(level: number, celebrate = true): void {
    if (!celebrate) {
      this.level.textContent = String(level);
      return;
    }
    if (this.level.textContent !== String(level)) {
      element<HTMLProgressElement>('#level-progress').value = 0;
      if (level > Number(this.level.textContent)) {
        const banner = element('#level-banner');
        banner.textContent = `LEVEL ${level}`;
        banner.getAnimations().forEach((a) => a.cancel());
        const gentle = this.preferences.value.animation === 'reduced';
        banner.animate(
          [
            { opacity: 0, clipPath: gentle ? 'none' : 'inset(-60% 100% -60% -20%)' },
            { opacity: 1, clipPath: gentle ? 'none' : 'inset(-60% -20% -60% -20%)', offset: 0.25 },
            { opacity: 1, offset: 0.875 },
            { opacity: 0 },
          ],
          { duration: gentle ? 600 : 1600 },
        );
        const beam = element('#level-beam');
        const emblem = element('.level-emblem');
        const refill = element('#level-refill');
        for (const node of [beam, emblem, refill]) node.getAnimations().forEach((a) => a.cancel());
        if (!gentle) {
          beam.animate(
            [
              { opacity: 0, transform: 'translateX(-100%)' },
              { opacity: 1, offset: 0.15 },
              { opacity: 1, offset: 0.8 },
              { opacity: 0, transform: 'translateX(100%)' },
            ],
            { duration: 400 },
          );
          emblem.animate(
            [
              { transform: 'scale(1)', filter: 'brightness(1)' },
              {
                transform: 'scale(1.16)',
                filter: 'brightness(1.8) drop-shadow(0 0 12px #ffdc66)',
                offset: 0.3,
              },
              { transform: 'scale(1)', filter: 'brightness(1)' },
            ],
            { duration: 900 },
          );
          refill.animate(
            [
              { opacity: 1, transform: 'scaleX(0)' },
              { opacity: 1, transform: 'scaleX(1)', offset: 0.5 },
              { opacity: 1, transform: 'scaleX(1)', offset: 0.7 },
              { opacity: 0, transform: 'scaleX(1)' },
            ],
            { duration: 800 },
          );
        }
      }
      this.level.textContent = String(level);
      const duration = TIMING[this.preferences.value.animation].level;
      if (duration)
        this.level.animate(
          [
            { transform: 'scale(1)', textShadow: '0 0 0 #43d4d0' },
            {
              transform: 'scale(1.16)',
              textShadow: '0 0 16px #43d4d0',
              boxShadow: '0 0 0 2px #43d4d066',
              offset: 0.4,
            },
            { transform: 'scale(1)', textShadow: '0 0 0 #43d4d0' },
          ],
          { duration },
        );
    }
  }
  combo(wave: number, row = 5): void {
    this.message(`Combo \u00d7${wave}`);
    const combo = element('#combo');
    combo.textContent = `Combo \u00d7${wave}`;
    combo.style.top = `${((Math.max(0.5, row - 0.5) * 80) / 832) * 100}%`;
    combo.style.fontSize = `${Math.min(42, 28 + (wave - 2) * 3)}px`;
    combo.style.setProperty('--combo-glow', `${Math.min(32, 16 + wave * 3)}px`);
    combo.getAnimations().forEach((a) => a.cancel());
    const gentle = this.preferences.value.animation === 'reduced';
    combo.animate(
      [
        { opacity: 0, transform: gentle ? 'none' : 'scale(0.6)' },
        { opacity: 1, transform: gentle ? 'none' : 'scale(1.1)', offset: 0.2 },
        { opacity: 1, transform: gentle ? 'none' : 'scale(1)', offset: 0.35 },
        { opacity: 1, offset: 0.75 },
        { opacity: 0 },
      ],
      { duration: gentle ? 200 : TIMING[this.preferences.value.animation].combo * 2 },
    );
  }

  reward(
    points: number,
    row = 5,
    occupied: readonly { x: number; y: number; displayWidth: number; displayHeight: number }[] = [],
  ): void {
    const reward = element('#reward');
    reward.textContent = `+${formatScore(points)}`;
    reward.dataset.popups = String(Number(reward.dataset.popups ?? 0) + 1);
    reward.style.fontSize = `${Math.min(56, 32 + Math.log2(Math.max(1, points / 8)) * 4)}px`;
    reward.getAnimations().forEach((animation) => animation.cancel());
    // Place the text in the nearest clear space above the cleared row. Use the
    // displayed bars, since the engine has already committed the entire turn.
    const scale = this.surface.getBoundingClientRect().width / 640;
    const text = document.createRange();
    text.selectNodeContents(reward);
    const halfWidth = (text.getBoundingClientRect().width + 12) / scale / 2;
    const height = (reward.offsetHeight + 12) / scale;
    let anchor = row * 80;
    for (;;) {
      const blockers = occupied.filter(
        (bar) =>
          bar.x < 320 + halfWidth &&
          bar.x + bar.displayWidth > 320 - halfWidth &&
          bar.y < anchor &&
          bar.y + bar.displayHeight > anchor - height,
      );
      if (!blockers.length) break;
      anchor = Math.min(...blockers.map((bar) => bar.y));
    }
    reward.style.top = `${(anchor / 832) * 100}%`;
    const gentle = this.preferences.value.animation === 'reduced';
    reward.animate(
      [
        {
          opacity: 0,
          transform: gentle
            ? 'translateY(calc(-100% - 6px))'
            : 'translateY(calc(-100% - 6px)) scale(0.8)',
        },
        {
          opacity: 1,
          transform: gentle
            ? 'translateY(calc(-100% - 6px))'
            : 'translateY(calc(-100% - 6px)) scale(1.1)',
          offset: 0.12,
        },
        {
          opacity: 1,
          transform: gentle
            ? 'translateY(calc(-100% - 6px))'
            : 'translateY(calc(-100% - 6px)) scale(1)',
          offset: 0.3,
        },
        { opacity: 1, offset: 0.75 },
        {
          opacity: 0,
          transform:
            this.preferences.value.animation === 'reduced'
              ? 'translateY(calc(-100% - 6px))'
              : 'translateY(calc(-100% - 22px))',
        },
      ],
      {
        duration: Math.max(650, TIMING[this.preferences.value.animation].reward),
      },
    );
  }
}
