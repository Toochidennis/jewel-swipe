import * as Phaser from 'phaser';
import type { Bar, GameEvent, RowDefinition } from '@prismline/game-contracts';
import { Playback, PlaybackCancelled } from '../play/playback';
import { Sequencer } from '../play/sequencer';
import { bakeTextures } from '../art/textures';
import { PointerController } from '../input/pointer';
import { KeyboardController } from '../input/keyboard';
import { TIMING, playbackBudget } from '../fx/timing';
import { SHIMMER_EVERY_MS, shimmer, specialOf } from '../fx/gem-life';
import { BarSelection } from './selection';
import { CELL, drawPreview, jewel } from './jewels';
import type { GameSession, SessionResult } from './session';
import type { GameShell } from './shell';

/** Event coordinates are presentation instructions, never a second simulation. */
export class PlayScene extends Phaser.Scene {
  readonly chosen: BarSelection;
  paused = false;
  private readonly keyboardInput: KeyboardController;
  private readonly bars = new Map<number, Phaser.GameObjects.Image>();
  private board!: Phaser.GameObjects.Container;
  private grid!: Phaser.GameObjects.Graphics;
  private selection!: Phaser.GameObjects.Graphics;
  private preview?: Phaser.GameObjects.Container;
  private readonly pointerInput: PointerController;
  private ready = false;
  private boardWidth = 0;
  private boardHeight = 0;
  private textureDpr = 0;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  get isReady(): boolean {
    return this.ready;
  }
  private readonly pending = new Set<() => void>();
  private speed = 1;
  private playback?: Playback;
  private readonly clock = new Sequencer(
    () => {
      this.reconcile();
    },
    () => {
      this.session.finishPlayback();
      this.shell.update(this.session.state, false);
    },
    () => {
      this.captureTarget = null;
      this.captureHeld = false;
      this.tweens.killAll();
      this.clearGlints();
      for (const resolve of this.pending) resolve();
      this.pending.clear();
      this.pointerInput.returning = false;
      this.playback?.clear();
      this.board?.setPosition(0, 0);
    },
  );
  playbackStage(): string {
    return this.playback?.stage ?? 'idle';
  }
  private captureTarget: string | null = null;
  private captureElapsed = 0;
  captureHeld = false;
  captureAtStage(stage: string | null): void {
    this.captureTarget = stage;
    this.captureElapsed = 0;
    this.captureHeld = false;
    this.tweens.resumeAll();
    this.playback?.freeze(false);
  }
  lastPlaybackMs = 0;
  lastPlaybackStages() {
    return this.playback?.measurements.map((stage) => ({ ...stage })) ?? [];
  }
  private samples: number[] = [];
  private sampleIndex = 0;
  private sampleTotal = 0;
  private slowMs = 0;
  private shimmerMs = 0;
  private readonly glints = new Set<Phaser.GameObjects.GameObject>();
  autoReduced = false;
  fps(): number {
    return this.samples.length ? (1000 * this.samples.length) / this.sampleTotal : 0;
  }
  override update(_time: number, delta: number): void {
    if (this.paused || document.hidden) return;
    if (this.captureTarget && this.playback?.stage === this.captureTarget) {
      this.captureElapsed += delta;
      if (
        this.captureElapsed >=
        (this.captureTarget === 'clear-burst' || this.captureTarget === 'cascade'
          ? 20
          : TIMING[this.shell.preferences.value.animation].fallMin / 2)
      ) {
        this.tweens.pauseAll();
        this.captureHeld = true;
        this.playback?.freeze(true);
      }
    }
    this.sampleTotal += delta - (this.samples[this.sampleIndex] ?? 0);
    this.samples[this.sampleIndex] = delta;
    this.sampleIndex = (this.sampleIndex + 1) % 120;
    this.slowMs = delta > 20 ? this.slowMs + delta : 0;
    if (this.slowMs > TIMING.normal.demoteAfter) this.autoReduced = true;
    this.shimmerMs += delta;
    if (this.shimmerMs >= SHIMMER_EVERY_MS) {
      this.shimmerMs = 0;
      this.shimmerSpecials();
    }
  }
  /** Killed tweens never complete, so interrupted glints are removed here. */
  private clearGlints(): void {
    for (const glint of this.glints) glint.destroy();
    this.glints.clear();
  }
  /** Set stones catch the light in turn, so a special is visible before it is cleared. */
  private shimmerSpecials(): void {
    const prefs = this.shell.preferences.value;
    if (
      this.captureTarget ||
      this.session.isBusy ||
      this.hasSelection ||
      this.autoReduced ||
      prefs.effects === 'reduced' ||
      prefs.animation === 'reduced' ||
      this.session.state.phase === 'GAME_OVER'
    )
      return;
    let order = 0;
    for (const sprite of this.bars.values())
      if (sprite.active && specialOf(sprite.texture.key))
        shimmer(this, this.board, sprite, order++ * 180, this.glints);
  }
  lastEvents: readonly GameEvent[] = [];
  displayedPreview: RowDefinition | null = null;
  previewGraphics() {
    return (this.preview?.list ?? []).slice(1).map((child) => {
      const sprite = child as Phaser.GameObjects.Image;
      return {
        x: sprite.x,
        y: sprite.y + (this.preview?.y ?? 0),
        texture: sprite.texture.key,
        width: sprite.displayWidth,
        height: sprite.displayHeight,
      };
    });
  }

  topRowMarkers: number[] = [];
  presentation() {
    return [...this.bars].map(([id, sprite]) => ({ id, x: sprite.x / CELL, y: sprite.y / CELL }));
  }
  private resizeObserver?: ResizeObserver;

  constructor(
    private readonly session: GameSession,
    private readonly shell: GameShell,
  ) {
    super('atelier');
    this.chosen = new BarSelection(session);
    this.pointerInput = new PointerController(
      this,
      session,
      shell,
      this.bars,
      () => this.selection,
      (target, values, duration) => this.tween(target, values, duration),
    );
    this.keyboardInput = new KeyboardController(this, session, shell, (bar) => {
      this.selection.clear();
      this.outline(bar, bar.x);
    });
  }
  create(): void {
    this.board = this.add.container(0, 0);
    this.grid = this.add.graphics().setDepth(-2);
    this.selection = this.add.graphics().setDepth(10);
    this.board.add([this.grid, this.selection]);
    this.ready = true;
    this.resize();
    this.playback = new Playback(
      this,
      this.bars,
      this.shell,
      this.board,
      (row) => this.setPreview(row),
      (targets, values, duration, ease) => this.tween(targets, values, duration, ease),
    );
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.shell.surface);
    window.addEventListener('resize', this.onResize);
    const surface = this.shell.surface;
    surface.addEventListener('pointerdown', this.pointerInput.down);
    surface.addEventListener('pointermove', this.pointerInput.move);
    surface.addEventListener('pointerup', this.pointerInput.up);
    surface.addEventListener('pointercancel', this.pointerInput.cancel);
    surface.addEventListener('lostpointercapture', this.pointerInput.cancel);
    this.game.canvas.addEventListener('webglcontextlost', this.contextLost);
    this.game.canvas.addEventListener('webglcontextrestored', this.contextRestored);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.interrupt();
      this.pointerInput.resetArt();
      this.resizeObserver?.disconnect();
      clearTimeout(this.resizeTimer);
      window.removeEventListener('resize', this.onResize);
      surface.removeEventListener('pointerdown', this.pointerInput.down);
      surface.removeEventListener('pointermove', this.pointerInput.move);
      surface.removeEventListener('pointerup', this.pointerInput.up);
      surface.removeEventListener('pointercancel', this.pointerInput.cancel);
      surface.removeEventListener('lostpointercapture', this.pointerInput.cancel);
      this.game.canvas.removeEventListener('webglcontextlost', this.contextLost);
      this.game.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
      this.playback?.destroy();
      this.ready = false;
    });
  }
  private readonly onResize = () => {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.resize(), 150);
  };
  private readonly contextLost = (): void => {
    this.interrupt();
    this.shell.message('Graphics interrupted. Reload to resume your saved run.');
  };
  private readonly contextRestored = (): void => this.reconcile();
  private resize(): void {
    if (!this.ready) return;
    const rect = this.shell.surface.getBoundingClientRect();
    const dpr = window.devicePixelRatio;
    if (
      rect.width === this.boardWidth &&
      rect.height === this.boardHeight &&
      dpr === this.textureDpr
    )
      return;
    if (this.session.isBusy) this.interrupt();
    else this.cancelDrag();
    this.boardWidth = rect.width;
    this.boardHeight = rect.height;
    this.textureDpr = dpr;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.round((width * 832) / 640);
    this.scale.resize(width, height);
    this.cameras.main
      .setViewport(0, 0, width, height)
      .setZoom(width / 640)
      .setScroll(0, 0)
      .setOrigin(0, 0);
    this.playback?.destroy();
    this.pointerInput.resetArt();
    bakeTextures(this, width / 640);
    if (this.playback)
      this.playback = new Playback(
        this,
        this.bars,
        this.shell,
        this.board,
        (row) => this.setPreview(row),
        (targets, values, duration, ease) => this.tween(targets, values, duration, ease),
      );
    this.reconcile(true);
  }
  reconcile(keepSelection = false): void {
    if (!this.ready) return;
    for (const sprite of this.bars.values()) sprite.destroy();
    this.bars.clear();
    this.clearGlints();
    for (const bar of this.session.state.bars) {
      const sprite = jewel(this, bar).setPosition(bar.x * CELL, bar.y * CELL);
      if (this.session.state.phase === 'GAME_OVER')
        sprite.setTexture(`stone-${bar.length}`).setDisplaySize(bar.length * CELL, CELL);
      this.board.add(sprite);
      this.bars.set(bar.id, sprite);
    }
    this.setPreview(this.session.state.nextRow);
    if (!keepSelection) this.chosen.cancel();
    this.shell.selectionChanged(this.chosen);
    this.selection.clear();
    this.topRowMarkers = [];
    if (this.session.state.phase === 'GAME_OVER') {
      for (const bar of this.session.state.bars.filter((item) => item.y === 0)) {
        this.outline(bar, bar.x, 0xff7185, 5);
        this.topRowMarkers.push(bar.id);
      }
      this.board.bringToTop(this.selection);
    }
    this.grid.clear();
    const danger = this.session.state.bars.some((bar) => bar.y <= 2);
    this.shell.surface.classList.toggle('danger-board', danger);
    this.shell.surface.classList.toggle('petrified', this.session.state.phase === 'GAME_OVER');
    this.grid.fillStyle(0x14092f, 0.68).fillRoundedRect(0, 0, 640, 800, 10);
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 8; x++)
        this.grid
          .fillStyle(0xb685ee, (x + y) % 2 ? 0.025 : 0.045)
          .fillRoundedRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4, 7);
    this.grid.lineStyle(1.2, 0xc4a6ff, 0.2);
    for (let x = 1; x < 8; x++) this.grid.lineBetween(x * CELL, 0, x * CELL, 800);
    for (let y = 1; y < 10; y++) this.grid.lineBetween(0, y * CELL, 640, y * CELL);
    this.shell.update(this.session.state, this.session.isBusy);
    if (keepSelection && this.chosen.bar) this.showSelection();
  }
  private setPreview(row: RowDefinition | null): void {
    this.displayedPreview = row;
    this.preview?.destroy();
    this.preview = drawPreview(this, row);
  }
  private outline(bar: Bar, x: number, color = 0x43d4d0, width = 3): void {
    this.selection
      .lineStyle(width, color)
      .strokeRoundedRect(x * CELL + 4, bar.y * CELL + 4, bar.length * CELL - 8, CELL - 8, 9);
  }
  private showSelection(): void {
    this.selection.clear();
    const bar = this.chosen.bar;
    this.shell.surface.dataset.lane = String(!!bar);
    if (bar) {
      this.selection
        .fillStyle(0xf3d9ff, 0.18)
        .fillRect(this.chosen.x * CELL, 0, bar.length * CELL, 800);
      for (const x of this.chosen.targets)
        this.selection
          .fillStyle(0x43d4d0, 0.12)
          .fillRoundedRect(x * CELL + 4, bar.y * CELL + 4, bar.length * CELL - 8, CELL - 8, 9);
      this.outline(bar, this.chosen.x);
      this.bars.get(bar.id)?.setPosition(this.chosen.x * CELL, bar.y * CELL);
    }
    this.shell.selectionChanged(this.chosen);
  }
  selectBar(id: number): void {
    if (this.paused || this.session.isBusy) return;
    this.cancelSelection();
    if (this.chosen.select(id)) {
      this.shell.sound.play('select');
      this.showSelection();
    }
  }
  stepSelection(direction: -1 | 1): void {
    if (this.paused || this.session.isBusy) return;
    this.chosen.step(direction);
    this.showSelection();
  }
  confirmSelection(): void {
    if (this.paused || this.session.isBusy) return;
    const result = this.chosen.commit();
    this.shell.selectionChanged(this.chosen);
    this.selection.clear();
    if (result) void this.play(result);
    else this.reconcile();
    this.shell.surface.focus({ preventScroll: true });
  }
  cancelSelection(): void {
    this.cancelDrag();
    const bar = this.chosen.bar;
    if (bar) this.bars.get(bar.id)?.setPosition(bar.x * CELL, bar.y * CELL);
    this.chosen.cancel();
    this.selection?.clear();
    this.shell.surface.dataset.lane = 'false';
    this.shell.selectionChanged(this.chosen);
  }
  get hasSelection(): boolean {
    return !!this.chosen.bar || this.pointerInput.active;
  }
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.shell.sound.pause(paused);
    if (paused) {
      this.interrupt();
      this.tweens.pauseAll();
      this.shell.settleMotion();
    } else this.tweens.resumeAll();
  }
  keyboard(key: string): boolean {
    return this.pointerInput.returning ? false : this.keyboardInput.handle(key);
  }
  cancelDrag(): void {
    this.pointerInput.cancelDrag();
  }
  interrupt(): void {
    if (!this.ready) return;
    this.shell.surface.classList.remove('petrifying');
    document
      .querySelector('#loss-title')
      ?.getAnimations()
      .forEach((a) => a.cancel());
    this.cancelSelection();
    this.clock.skip();
    this.session.finishPlayback();
    this.reconcile();
  }

  async play(result: SessionResult): Promise<void> {
    if (result.status !== 'accepted') {
      if (result.rejection) this.shell.message(result.rejection.message);
      return;
    }
    if (!this.ready) {
      this.session.finishPlayback();
      return;
    }
    const started = performance.now();
    let sequenced = false;
    try {
      if (document.hidden) {
        this.interrupt();
        return;
      }
      this.lastEvents = result.events;
      this.cancelSelection();
      this.speed =
        this.shell.preferences.value.animation === 'reduced'
          ? 1
          : Math.min(
              1,
              TIMING[this.shell.preferences.value.animation].cap /
                Math.max(
                  1,
                  playbackBudget(result.events, TIMING[this.shell.preferences.value.animation]),
                ),
            );
      this.shell.update(this.session.state, true);
      const stages =
        this.playback?.stages(
          result.events,
          TIMING[this.shell.preferences.value.animation],
          this.autoReduced || this.shell.preferences.value.effects === 'reduced',
        ) ?? [];
      sequenced = true;
      await this.clock.run(stages);
      const clears = result.events.filter((event) => event.type === 'RowsCleared');
      const rows = clears.reduce((sum, event) => sum + event.payload.rowIndices.length, 0);
      const points = result.events.reduce(
        (sum, event) => sum + (event.type === 'ScoreChanged' ? event.payload.delta : 0),
        0,
      );
      if (rows && this.session.state.phase !== 'GAME_OVER' && this.session.legalMoves().length)
        this.shell.message(`Cleared ${rows} ${rows === 1 ? 'row' : 'rows'}, +${points}`);
    } catch (error) {
      if (!(error instanceof PlaybackCancelled)) throw error;
    } finally {
      if (!sequenced) {
        try {
          this.reconcile();
        } finally {
          this.session.finishPlayback();
          this.shell.update(this.session.state, false);
        }
      }
      this.lastPlaybackMs = performance.now() - started;
    }
  }
  private tween(
    targets: object | object[],
    values: Record<string, number>,
    duration: number,
    ease = 'Cubic.easeOut',
  ): Promise<void> {
    if (!duration) {
      for (const target of Array.isArray(targets) ? targets : [targets])
        Object.assign(target, values);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = () => {
        this.pending.delete(done);
        resolve();
      };
      this.pending.add(done);
      this.tweens.add({
        targets,
        ...values,
        duration: duration * this.speed,
        ease,
        onComplete: done,
      });
    });
  }
}
