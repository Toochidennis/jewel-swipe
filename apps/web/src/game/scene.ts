import * as Phaser from 'phaser';
import type { Bar, GameEvent, RowDefinition } from '@prismline/game-contracts';
import { BarSelection } from './selection';
import { CELL, drawPreview, jewel } from './jewels';
import type { GameSession, SessionResult } from './session';
import type { GameShell } from './shell';

interface Drag {
  moved: boolean;
  startX: number;
  pointerId: number;
  bar: Bar;
  offset: number;
  targets: readonly number[];
  sprite: Phaser.GameObjects.Graphics;
}
/** Event coordinates are presentation instructions, never a second simulation. */
export class PlayScene extends Phaser.Scene {
  readonly chosen: BarSelection;
  paused = false;
  private focusedId: number | undefined;
  private readonly bars = new Map<number, Phaser.GameObjects.Graphics>();
  private grid!: Phaser.GameObjects.Graphics;
  private selection!: Phaser.GameObjects.Graphics;
  private preview?: Phaser.GameObjects.Container;
  private drag: Drag | undefined;
  private ready = false;
  private generation = 0;
  private readonly pending = new Set<() => void>();
  private speed = 1;
  lastEvents: readonly GameEvent[] = [];
  displayedPreview: RowDefinition | null = null;
  previewGraphics() {
    return (this.preview?.list ?? []).slice(1).map((child) => {
      const sprite = child as Phaser.GameObjects.Graphics;
      return {
        x: sprite.x + (this.preview?.x ?? 0),
        y: sprite.y + (this.preview?.y ?? 0),
        commands: [...sprite.commandBuffer],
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
  }
  create(): void {
    this.grid = this.add.graphics().setDepth(-2);
    this.selection = this.add.graphics().setDepth(10);
    this.ready = true;
    this.reconcile();
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.shell.surface);
    window.addEventListener('resize', this.onResize);
    const surface = this.shell.surface;
    surface.addEventListener('pointerdown', this.down);
    surface.addEventListener('pointermove', this.move);
    surface.addEventListener('pointerup', this.up);
    surface.addEventListener('pointercancel', this.cancel);
    surface.addEventListener('lostpointercapture', this.cancel);
    this.game.canvas.addEventListener('webglcontextlost', this.contextLost);
    this.game.canvas.addEventListener('webglcontextrestored', this.contextRestored);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.interrupt();
      this.resizeObserver?.disconnect();
      window.removeEventListener('resize', this.onResize);
      surface.removeEventListener('pointerdown', this.down);
      surface.removeEventListener('pointermove', this.move);
      surface.removeEventListener('pointerup', this.up);
      surface.removeEventListener('pointercancel', this.cancel);
      surface.removeEventListener('lostpointercapture', this.cancel);
      this.game.canvas.removeEventListener('webglcontextlost', this.contextLost);
      this.game.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
      this.ready = false;
    });
  }
  private readonly onResize = () => this.resize();
  private readonly contextLost = (): void => {
    this.interrupt();
    this.shell.message('Graphics interrupted. Reload to resume your saved run.');
  };
  private readonly contextRestored = (): void => this.reconcile();
  private resize(): void {
    if (!this.ready) return;
    // CSS scales the logical board during playback; resizing must not skip engine events.
    this.cancelDrag();
    const rect = this.shell.surface.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * window.devicePixelRatio));
    const height = Math.round((width * 944) / 640);
    this.scale.resize(width, height);
    this.cameras.main
      .setViewport(0, 0, width, height)
      .setZoom(width / 640)
      .setScroll(0, 0)
      .setOrigin(0, 0);
    if (!this.session.isBusy) this.reconcile(true);
  }
  reconcile(keepSelection = false): void {
    if (!this.ready) return;
    for (const sprite of this.bars.values()) sprite.destroy();
    this.bars.clear();
    for (const bar of this.session.state.bars)
      this.bars.set(bar.id, jewel(this, bar).setPosition(bar.x * CELL, bar.y * CELL));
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
    }
    this.grid.clear();
    const danger = this.session.state.bars.some((bar) => bar.y <= 2);
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 8; x++) {
        this.grid
          .fillStyle(0x1b303c)
          .fillRoundedRect(x * CELL + 3, y * CELL + 3, CELL - 6, CELL - 6, 7);
        if (danger && y <= 2)
          this.grid
            .fillStyle(0xff7185, 0.07 * (3 - y))
            .fillRoundedRect(x * CELL + 3, y * CELL + 3, CELL - 6, CELL - 6, 7);
      }
    this.grid
      .lineStyle(2, danger ? 0xff7185 : 0x38535f, danger ? 0.6 : 0.4)
      .lineBetween(6, 1, 634, 1);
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
    if (bar) {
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
    if (this.chosen.select(id)) this.showSelection();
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
    this.shell.selectionChanged(this.chosen);
  }
  get hasSelection(): boolean {
    return !!this.chosen.bar || !!this.drag;
  }
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.interrupt();
  }
  keyboard(key: string): boolean {
    if (this.paused || this.session.isBusy || this.session.state.phase !== 'READY') return false;
    if (this.chosen.bar) {
      if (key === 'ArrowLeft' || key === 'ArrowRight')
        this.stepSelection(key === 'ArrowLeft' ? -1 : 1);
      else if (key === 'Enter' || key === ' ') this.confirmSelection();
      else if (key === 'Escape') this.cancelSelection();
      else return false;
      return true;
    }
    const bars = [...this.session.state.bars].sort((a, b) => a.y - b.y || a.x - b.x);
    if (!bars.length) return false;
    let index = bars.findIndex((bar) => bar.id === this.focusedId);
    if (key.startsWith('Arrow')) {
      index =
        (index + (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1) + bars.length) % bars.length;
      const bar = bars[index];
      if (bar) {
        this.focusedId = bar.id;
        this.selection.clear();
        this.outline(bar, bar.x);
        this.shell.message(
          `Bar ${bar.id}, length ${bar.length}, row ${bar.y + 1}, column ${bar.x + 1}. Enter to select.`,
        );
      }
    } else if (key === 'Enter' || key === ' ') {
      const bar = bars[index < 0 ? 0 : index];
      if (bar) this.selectBar(bar.id);
    } else return false;
    return true;
  }
  cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    drag.sprite.setPosition(drag.bar.x * CELL, drag.bar.y * CELL).setDepth(0);
    this.selection.clear();
    if (this.shell.surface.hasPointerCapture(drag.pointerId))
      this.shell.surface.releasePointerCapture(drag.pointerId);
    this.shell.update(this.session.state, this.session.isBusy);
  }
  interrupt(): void {
    if (!this.ready) return;
    this.generation++;
    this.cancelSelection();
    this.tweens.killAll();
    for (const resolve of this.pending) resolve();
    this.pending.clear();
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
    if (document.hidden) {
      this.interrupt();
      return;
    }
    this.lastEvents = result.events;
    this.cancelSelection();
    const generation = ++this.generation;
    // Bound long chains to about five seconds, while preserving every event's order.
    this.speed = Math.min(1, 5000 / Math.max(1, result.events.length * 160));
    this.shell.update(this.session.state, true);
    try {
      for (const event of result.events) {
        if (generation !== this.generation) return;
        await this.event(event, generation);
      }
    } finally {
      if (generation === this.generation) {
        this.session.finishPlayback();
        this.reconcile();
        const clears = result.events.filter((event) => event.type === 'RowsCleared');
        const rows = clears.reduce((sum, event) => sum + event.payload.rowIndices.length, 0);
        const points = clears.reduce((sum, event) => sum + event.payload.pointsAwarded, 0);
        if (rows && this.session.state.phase !== 'GAME_OVER' && this.session.legalMoves().length)
          this.shell.message(`Cleared ${rows} ${rows === 1 ? 'row' : 'rows'}, +${points}`);
      }
    }
  }
  private async event(event: GameEvent, generation: number): Promise<void> {
    switch (event.type) {
      case 'MoveCommitted': {
        const sprite = this.bars.get(event.payload.blockId);
        if (sprite) await this.tween(sprite, { x: event.payload.toX * CELL }, 130);
        break;
      }
      case 'BarsFell':
        await Promise.all(
          event.payload.moves.map((move) => {
            const sprite = this.bars.get(move.blockId);
            return sprite ? this.tween(sprite, { y: move.toY * CELL }, 160) : Promise.resolve();
          }),
        );
        break;
      case 'RowsCleared': {
        const sprites = event.payload.removedBarIds.flatMap((id) => {
          const sprite = this.bars.get(id);
          return sprite ? [sprite] : [];
        });
        const highlight = this.add.graphics().setDepth(8).setAlpha(0);
        for (const row of event.payload.rowIndices) {
          highlight.fillStyle(0xffc66d, 0.45).fillRoundedRect(2, row * CELL + 2, 636, CELL - 4, 7);
        }
        try {
          await this.tween(highlight, { alpha: 1 }, 90);
          if (generation !== this.generation) return;
          this.shell.reward(event.payload.pointsAwarded);
          await this.tween([...sprites, highlight], { alpha: 0 }, 170);
          if (generation !== this.generation) return;
        } finally {
          highlight.destroy();
        }
        for (const id of event.payload.removedBarIds) {
          this.bars.get(id)?.destroy();
          this.bars.delete(id);
        }
        break;
      }
      case 'BoardShiftedUp':
        await Promise.all(
          event.payload.barIds.map((id, index) => {
            const sprite = this.bars.get(id);
            const row = event.payload.toRows[index];
            return sprite && row !== undefined
              ? this.tween(sprite, { y: row * CELL }, 160)
              : Promise.resolve();
          }),
        );
        break;
      case 'RowInserted': {
        this.setPreview(null);
        const sprites = event.payload.bars.map((bar) => {
          const sprite = jewel(this, bar)
            .setPosition(bar.x * CELL, 10 * CELL)
            .setAlpha(0);
          this.bars.set(bar.id, sprite);
          return sprite;
        });
        await this.tween(sprites, { y: 9 * CELL, alpha: 1 }, 200);
        break;
      }
      case 'ScoreChanged':
        this.shell.setScore(event.payload.to);
        break;
      case 'LevelChanged':
        this.shell.levelChanged(event.payload.toLevel);
        break;
      case 'PreviewLocked':
        this.setPreview(event.payload.rowDefinition);
        break;
      case 'DeadlockDetected':
        this.shell.message('No blocks can slide. Advance the next row to continue.');
        break;
      case 'GameEnded':
        this.shell.message('Top row occupied');
        break;
      case 'TurnStarted':
      case 'RowAdvanced':
      case 'DeadlockCleared':
        break;
    }
  }
  private tween(
    targets: Phaser.GameObjects.Graphics | Phaser.GameObjects.Graphics[],
    values: { x?: number; y?: number; alpha?: number },
    duration: number,
  ): Promise<void> {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return new Promise((resolve) => {
      const done = () => {
        this.pending.delete(done);
        resolve();
      };
      this.pending.add(done);
      this.tweens.add({
        targets,
        ...values,
        duration: reduced ? Math.min(40, duration) : duration * this.speed,
        ease: 'Sine.easeInOut',
        onComplete: done,
      });
    });
  }
  private point(event: PointerEvent): { x: number; y: number } {
    const bounds = this.shell.surface.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * 640) / bounds.width,
      y: ((event.clientY - bounds.top) * 640) / bounds.width,
    };
  }
  private readonly down = (event: PointerEvent): void => {
    if (
      !this.ready ||
      this.paused ||
      this.drag ||
      this.session.isBusy ||
      this.session.state.phase !== 'READY' ||
      event.button !== 0
    )
      return;
    const point = this.point(event);
    const bar = this.session.state.bars.find(
      (bar) =>
        point.x >= bar.x * CELL &&
        point.x < (bar.x + bar.length) * CELL &&
        point.y >= bar.y * CELL &&
        point.y < (bar.y + 1) * CELL,
    );
    if (!bar) return;
    this.cancelSelection();
    const sprite = this.bars.get(bar.id);
    if (!sprite) return;
    const targets = this.session.legalTargets(bar.id);
    if (targets.length === 0) {
      this.selectBar(bar.id);
      return;
    }
    event.preventDefault();
    this.shell.surface.setPointerCapture(event.pointerId);
    this.drag = {
      moved: false,
      startX: point.x,
      pointerId: event.pointerId,
      bar,
      sprite,
      targets: [bar.x, ...targets],
      offset: point.x - bar.x * CELL,
    };
    sprite.setDepth(5);
    this.selection.clear();
    for (const x of targets)
      this.selection
        .lineStyle(2, 0x43d4d0, 0.45)
        .strokeRoundedRect(x * CELL + 4, bar.y * CELL + 4, bar.length * CELL - 8, CELL - 8, 9);
    this.shell.message('Release to slide. Escape to cancel.');
  };
  private readonly move = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = this.point(event);
    // Allow ordinary vertical drift, including below the bottom row, while x stays clamped.
    if (Math.abs(point.y - (drag.bar.y + 0.5) * CELL) > 1.5 * CELL) {
      this.cancelDrag();
      return;
    }
    event.preventDefault();
    const logicalTapThreshold = (10 * 640) / this.shell.surface.getBoundingClientRect().width;
    if (Math.abs(point.x - drag.startX) > logicalTapThreshold) drag.moved = true;
    const x = (point.x - drag.offset) / CELL;
    drag.sprite.x =
      Phaser.Math.Clamp(x, Math.min(...drag.targets), Math.max(...drag.targets)) * CELL;
  };
  private readonly up = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.move(event);
    if (!this.drag) return;
    const x = drag.sprite.x / CELL;
    const target = drag.targets.reduce(
      (closest, candidate) =>
        Math.abs(candidate - x) < Math.abs(closest - x) ? candidate : closest,
      drag.bar.x,
    );
    this.cancelDrag();
    if (!drag.moved) this.selectBar(drag.bar.id);
    else if (target !== drag.bar.x) void this.play(this.session.submit(drag.bar.id, target));
  };
  private readonly cancel = (event: PointerEvent): void => {
    if (this.drag?.pointerId === event.pointerId) this.cancelDrag();
  };
}
