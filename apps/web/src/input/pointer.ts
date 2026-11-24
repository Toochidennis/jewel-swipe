import type * as Phaser from 'phaser';
import type { Bar } from '@prismline/game-contracts';
import type { GameSession } from '../game/session';
import type { GameShell } from '../game/shell';
import type { PlayScene } from '../game/scene';
import { CELL } from '../art/textures';
import { TIMING } from '../fx/timing';
interface Drag {
  moved: boolean;
  startX: number;
  pointerId: number;
  bar: Bar;
  offset: number;
  targets: readonly number[];
  sprite: Phaser.GameObjects.Image;
}
export class PointerController {
  private drag: Drag | undefined;
  private glow: Phaser.GameObjects.Image | undefined;
  resetArt(): void {
    this.glow?.destroy();
    this.glow = undefined;
  }
  returning = false;
  get active(): boolean {
    return !!this.drag;
  }
  constructor(
    private readonly scene: PlayScene,
    private readonly session: GameSession,
    private readonly shell: GameShell,
    private readonly bars: Map<number, Phaser.GameObjects.Image>,
    private readonly overlay: () => Phaser.GameObjects.Graphics,
    private readonly animate: (
      target: object,
      values: Record<string, number>,
      duration: number,
    ) => Promise<void>,
  ) {}
  cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    this.glow?.setVisible(false);
    drag.sprite.setPosition(drag.bar.x * CELL, drag.bar.y * CELL).setDepth(0);
    drag.sprite.clearTint();
    drag.sprite.setDisplaySize(drag.bar.length * CELL, CELL);
    this.overlay().clear();
    if (this.shell.surface.hasPointerCapture(drag.pointerId))
      this.shell.surface.releasePointerCapture(drag.pointerId);
    this.shell.update(this.session.state, this.session.isBusy);
  }
  private point(event: PointerEvent): { x: number; y: number } {
    const bounds = this.shell.surface.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * 640) / bounds.width,
      y: ((event.clientY - bounds.top) * 640) / bounds.width,
    };
  }
  readonly down = (event: PointerEvent): void => {
    if (this.scene.isReady && this.session.isBusy && !this.scene.paused) {
      this.scene.interrupt();
      return;
    }
    if (
      !this.scene.isReady ||
      this.returning ||
      this.scene.paused ||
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
    this.shell.sound.play('select');
    this.scene.cancelSelection();
    const sprite = this.bars.get(bar.id);
    if (!sprite) return;
    const targets = this.session.legalTargets(bar.id);
    if (targets.length === 0) {
      this.scene.selectBar(bar.id);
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
    this.overlay().clear();
    const lo = Math.min(...this.drag.targets),
      hi = Math.max(...this.drag.targets);
    this.overlay()
      .fillStyle(0x43d4d0, 0.1)
      .fillRoundedRect(lo * CELL + 3, bar.y * CELL + 28, (hi - lo + bar.length) * CELL - 6, 24, 5);
    this.overlay()
      .lineStyle(3, 0x43d4d0, 0.5)
      .lineBetween(lo * CELL + 4, bar.y * CELL + 20, lo * CELL + 4, bar.y * CELL + 60)
      .lineBetween(
        (hi + bar.length) * CELL - 4,
        bar.y * CELL + 20,
        (hi + bar.length) * CELL - 4,
        bar.y * CELL + 60,
      );
    sprite.setTint(0xe4ffff);
    this.glow ??= this.scene.add.image(0, 0, 'dot').setBlendMode('ADD').setDepth(2);
    this.glow
      .setPosition(sprite.x + (bar.length * CELL) / 2, bar.y * CELL + 40)
      .setDisplaySize(bar.length * CELL + 24, CELL + 32)
      .setTint(0x43d4d0)
      .setAlpha(0.13)
      .setVisible(this.shell.preferences.value.animation !== 'reduced');
    if (this.shell.preferences.value.animation !== 'reduced') sprite.scaleY *= 1.03;
    this.shell.message('Release to slide. Escape to cancel.');
  };
  readonly move = (event: PointerEvent): void => {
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
      Math.max(Math.min(...drag.targets), Math.min(Math.max(...drag.targets), x)) * CELL;
    if (this.glow) this.glow.x = drag.sprite.x + (drag.bar.length * CELL) / 2;
  };
  readonly up = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.move(event);
    if (!this.drag) return;
    const releaseX = drag.sprite.x;
    const x = releaseX / CELL;
    const target = drag.targets.reduce(
      (closest, candidate) =>
        Math.abs(candidate - x) < Math.abs(closest - x) ? candidate : closest,
      drag.bar.x,
    );
    this.cancelDrag();
    if (!drag.moved) this.scene.selectBar(drag.bar.id);
    else if (target !== drag.bar.x) {
      drag.sprite.x = releaseX;
      void this.scene.play(this.session.submit(drag.bar.id, target));
    } else {
      drag.sprite.x = releaseX;
      this.returning = true;
      void this.animate(
        drag.sprite,
        { x: drag.bar.x * CELL },
        TIMING[this.shell.preferences.value.animation].slide,
      ).finally(() => {
        this.returning = false;
      });
    }
  };
  readonly cancel = (event: PointerEvent): void => {
    if (this.drag?.pointerId === event.pointerId) this.cancelDrag();
  };
}
