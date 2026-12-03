import type * as Phaser from 'phaser';
import { TIMING, type Timing } from './timing';
export class Effects {
  private readonly rings: Phaser.GameObjects.Image[];
  private ringIndex = 0;
  private readonly shards: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly dust: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly sparkles: Phaser.GameObjects.Particles.ParticleEmitter;
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly board: Phaser.GameObjects.Container,
  ) {
    this.rings = Array.from({ length: 8 }, () =>
      scene.add.image(0, 0, 'ring').setVisible(false).setDepth(11),
    );
    // As in the reference: a cleared jewel bursts into faceted chunks of its own colour
    // that fly up over the board, tumble and fall, with white star sparkles along the row.
    this.shards = scene.add.particles(0, 0, 'gem', {
      emitting: false,
      maxParticles: 160,
      lifespan: TIMING.normal.particleLife * 2.4,
      speed: { min: 240, max: 620 },
      angle: { min: 220, max: 320 },
      gravityY: 1800,
      scale: { min: 0.16, max: 0.32 },
      alpha: { start: 1, end: 0, ease: 'Cubic.easeIn' },
      rotate: { start: -180, end: 540, random: true },
      blendMode: 'NORMAL',
    });
    board.add(this.shards);
    this.sparkles = scene.add.particles(0, 0, 'glint', {
      emitting: false,
      maxParticles: 48,
      lifespan: TIMING.normal.particleLife * 1.6,
      speed: { min: 30, max: 160 },
      angle: { min: 200, max: 340 },
      scale: { start: 0.38, end: 0 },
      rotate: { start: 0, end: 90 },
      alpha: { start: 1, end: 0 },
      blendMode: 'SCREEN',
    });
    board.add(this.sparkles);
    this.dust = scene.add
      .particles(0, 0, 'dot', {
        emitting: false,
        maxParticles: 32,
        lifespan: TIMING.normal.particleLife * 0.6,
        speed: { min: 10, max: 60 },
        angle: { min: 200, max: 340 },
        scale: { start: 0.13, end: 0 },
        alpha: { start: 0.45, end: 0 },
        blendMode: 'NORMAL',
      })
      .setDepth(11);
  }
  burst(x: number, y: number, tint: number, wave: number, t: Timing, reduced: boolean): void {
    if (!t.particleLife) return;
    // Bars are re-added as the board settles; keep the chunks in front of them.
    this.board.bringToTop(this.shards);
    this.board.bringToTop(this.sparkles);
    this.shards.maxAliveParticles = reduced ? 32 : 160;
    this.shards
      .setParticleLifespan(t.particleLife * 2.4)
      .setParticleTint(tint)
      .explode(Math.round((reduced ? 4 : 12) * Math.min(1.2, 1 + (wave - 1) * 0.1)), x, y);
    if (!reduced) this.sparkles.explode(2, x, y);
  }
  land(x: number, y: number, t: Timing, reduced: boolean): void {
    this.dust.maxAliveParticles = reduced ? 8 : 32;
    if (t.particleLife)
      this.dust.setParticleLifespan(t.particleLife * 0.6).explode(reduced ? 2 : 5, x, y);
  }
  ring(x: number, y: number, t: Timing): void {
    if (!t.shake) return;
    const ring = this.rings[this.ringIndex++ % this.rings.length];
    if (!ring) return;
    this.scene.tweens.killTweensOf(ring);
    ring
      .setPosition(x, y)
      .setVisible(true)
      .setScale(0.65)
      .setTint(0xffc66d)
      .setBlendMode('ADD')
      .setAlpha(0.9);
    this.scene.tweens.add({
      targets: ring,
      scale: 2.5,
      alpha: 0,
      duration: t.combo,
      onComplete: () => ring.setVisible(false),
    });
  }
  freeze(value: boolean): void {
    if (value) {
      this.shards.pause();
      this.sparkles.pause();
      this.dust.pause();
    } else {
      this.shards.resume();
      this.sparkles.resume();
      this.dust.resume();
    }
  }
  clear(): void {
    this.freeze(false);
    this.shards.killAll();
    this.sparkles.killAll();
    this.dust.killAll();
    for (const ring of this.rings) {
      this.scene.tweens.killTweensOf(ring);
      ring.setVisible(false);
    }
  }
  destroy(): void {
    this.clear();
    this.shards.destroy();
    this.sparkles.destroy();
    this.dust.destroy();
    for (const ring of this.rings) ring.destroy();
  }
}
