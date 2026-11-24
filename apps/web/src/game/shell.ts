import type { GameState } from '@prismline/game-contracts';
import type { GameSession } from './session';
import type { PlayScene } from './scene';
function element<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing interface element: ${selector}`);
  return node;
}
/** Accessible DOM chrome; canvas contains only presentation and drag gestures. */
export class GameShell {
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
  constructor(
    private readonly session: GameSession,
    private readonly nextSeed: () => number,
  ) {
    element('#app').innerHTML = `
      <main class="atelier" aria-label="Prismline puzzle game">
        <header class="masthead"><span class="wordmark"><span class="brand-mark" aria-hidden="true">&#9671;</span> PRISMLINE</span><span class="edition">CLASSIC / 01</span></header>
        <section class="hud" aria-label="Run statistics">
          <div class="score-stat"><span class="label">SCORE</span><output id="score">0</output></div>
          <div><span class="label">BEST</span><output id="best">0</output></div>
          <div><span class="label">LEVEL</span><output id="level">01</output></div>
          <button id="new-game" class="quiet" type="button">New game</button>
        </section>
        <div class="play-area">
          <div id="game-surface" aria-label="Puzzle board. Drag jewels horizontally to release the blocks above.">
            <div class="preview-label"><span>NEXT ROW</span><span class="preview-detail">ONE ROW · EVERY MOVE</span></div>
          </div>
          <section id="deadlock-prompt" class="deadlock-prompt" aria-label="No available slides" hidden>
            <p>No blocks can slide.<br />Advance the next row to continue.</p>
            <button id="advance" class="primary" type="button" hidden>Advance row <span aria-hidden="true">&#8593;</span></button>
            <p id="advance-note" class="consequence" hidden>Raises the board and inserts the next row. Top row occupied ends the run.</p>
          </section>
          <section id="game-over" class="game-over" aria-labelledby="over-title" hidden>
            <div class="over-panel"><span class="label danger">RUN COMPLETE</span><h1 id="over-title">Top row occupied</h1><p>Every clear makes room.</p><div class="final-stats"><div><span class="label">FINAL SCORE</span><strong id="final-score">0</strong></div><div><span class="label">BEST</span><strong id="final-best">0</strong></div></div><button id="retry" class="primary" type="button">Try again <span aria-hidden="true">&#8599;</span></button></div>
          </section>
          <span id="reward" class="reward" aria-hidden="true"></span>
        </div>
        <footer class="guidance"><p id="status" role="status" aria-live="polite">Slide a jewel. Let gravity make room.</p></footer>
        <dialog id="restart-dialog" aria-labelledby="restart-title"><h2 id="restart-title">Start a new game?</h2><p>Your current run will be replaced.</p><div class="dialog-actions"><button id="keep-playing" class="quiet" type="button">Keep playing</button><button id="restart" class="primary" type="button">New game</button></div></dialog>
      </main>`;
    this.surface = element('#game-surface');
    this.score = element('#score');
    this.level = element('#level');
    this.bestLabel = element('#best');
    this.advance = element('#advance');
    this.status = element('#status');
    this.overlay = element('#game-over');
    this.confirm = element('#restart-dialog');
    try {
      const saved = Number(localStorage.getItem('prismline.best.v1'));
      if (Number.isSafeInteger(saved) && saved >= 0) this.best = saved;
    } catch {
      /* Storage may be disabled. */
    }
    this.update(session.state, false);
    if (session.notice) this.message(session.notice);
  }
  attach(scene: PlayScene): void {
    const restart = () => {
      this.confirm.close();
      scene.interrupt();
      this.session.newRun(this.nextSeed());
      scene.reconcile();
      this.message('A fresh start. Slide a jewel to begin.');
      element<HTMLButtonElement>('#new-game').focus();
    };
    element('#new-game').addEventListener('click', () => {
      scene.cancelDrag();
      if (this.session.state.turnNumber > 0 && this.session.state.phase === 'READY')
        this.confirm.showModal();
      else restart();
    });
    element('#keep-playing').addEventListener('click', () => this.confirm.close());
    element('#restart').addEventListener('click', restart);
    element('#retry').addEventListener('click', restart);
    this.advance.addEventListener('click', () => {
      void scene.play(this.session.advance());
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) scene.interrupt();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') scene.cancelDrag();
    });
  }
  update(state: GameState, busy: boolean): void {
    if (!busy) {
      this.setScore(state.score);
      this.levelChanged(state.level);
    }
    const deadlocked = !busy && state.phase === 'READY' && this.session.legalMoves().length === 0;
    this.advance.hidden = !deadlocked;
    this.advance.disabled = !deadlocked;
    element('#deadlock-prompt').hidden = !deadlocked;
    element('#advance-note').hidden = !deadlocked;
    this.surface.setAttribute('aria-busy', String(busy));
    const over = !busy && state.phase === 'GAME_OVER';
    this.overlay.hidden = !over;
    element('#final-score').textContent = state.score.toLocaleString();
    element('#final-best').textContent = this.best.toLocaleString();
    this.message(
      busy
        ? 'Settling…'
        : over
          ? 'Run complete. Top row occupied.'
          : deadlocked
            ? 'No blocks can slide. Advance the next row to continue.'
            : 'Slide a jewel. Let gravity make room.',
    );
    if (over && !this.lastOver) element<HTMLButtonElement>('#retry').focus({ preventScroll: true });
    this.lastOver = over;
  }
  setScore(score: number): void {
    this.score.textContent = score.toLocaleString();
    if (score > this.best) {
      this.best = score;
      try {
        localStorage.setItem('prismline.best.v1', String(this.best));
      } catch {
        /* Play on. */
      }
    }
    this.bestLabel.textContent = this.best.toLocaleString();
  }
  message(text: string): void {
    this.status.textContent = text;
  }
  levelChanged(level: number): void {
    this.level.textContent = String(level).padStart(2, '0');
  }
  reward(points: number): void {
    const reward = element('#reward');
    reward.textContent = `+${points.toLocaleString()}`;
    reward.getAnimations().forEach((animation) => animation.cancel());
    reward.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, offset: 0.2 },
        { opacity: 0, transform: 'translateY(-12px)' },
      ],
      {
        duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 100 : 600,
      },
    );
  }
}
