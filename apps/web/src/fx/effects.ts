import type * as Phaser from 'phaser';
import { TIMING, type Timing } from './timing';
export class Effects {
  private readonly rings: Phaser.GameObjects.Image[];
  private ringIndex = 0;
  private readonly shards: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly dust: Phaser.GameObjects.Particles.ParticleEmitter;
  constructor(
    private readonly scene: Phaser.Scene,
    board: Phaser.GameObjects.Container,
  ) {
    this.rings = Array.from({ length: 8 }, () =>
      scene.add.image(0, 0, 'ring').setVisible(false).setDepth(11),
    );
    this.shards = scene.add.particles(0, 0, 'shard', {
      emitting: false,
      maxParticles: 128,
      lifespan: (TIMING.normal.particleLife * 2) / 3,
      speed: { min: 700, max: 1000 },
      angle: { min: 200, max: 340 },
      gravityY: 14000,
      scale: { min: 0.2, max: 0.42 },
      alpha: { start: 1, end: 0, ease: 'Quad.easeIn' },
      rotate: { start: -180, end: 540, random: true },
      blendMode: 'NORMAL',
    });
    // Container children render in list order: grid, shards, then bar sprites.
    // A scene depth cannot place shards between children of the board container.
    board.addAt(this.shards, 1);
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
    this.shards.maxAliveParticles = reduced ? 24 : 128;
    this.shards
      .setParticleLifespan((t.particleLife * 2) / 3)
      .setParticleTint(tint)
      .explode(Math.round((reduced ? 3 : 10) * Math.min(1.2, 1 + (wave - 1) * 0.1)), x, y);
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
      this.dust.pause();
    } else {
      this.shards.resume();
      this.dust.resume();
    }
  }
  clear(): void {
    this.freeze(false);
    this.shards.killAll();
    this.dust.killAll();
    for (const ring of this.rings) {
      this.scene.tweens.killTweensOf(ring);
      ring.setVisible(false);
    }
  }
  destroy(): void {
    this.clear();
    this.shards.destroy();
    this.dust.destroy();
    for (const ring of this.rings) ring.destroy();
  }
}
