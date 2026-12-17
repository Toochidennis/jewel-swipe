import * as Phaser from 'phaser';
import type { Preferences } from '../settings';
import type { Sound } from '../audio/sound';
import { bakeTextures } from '../art/textures';
export type SpecialName = 'spark' | 'nova' | 'beam' | 'magnet' | 'echo' | 'guardian';
export const CONCEPTS: {
  id: SpecialName;
  name: string;
  color: number;
  description: string;
}[] = [
  {
    id: 'spark',
    name: 'Spark',
    color: 0xffcf65,
    description: 'Golden electricity. A bright little celebration.',
  },
  {
    id: 'nova',
    name: 'Nova',
    color: 0xf5a5dd,
    description: 'A radial blast through a ring of neighbours.',
  },
  {
    id: 'beam',
    name: 'Beam',
    color: 0x7ee8ff,
    description: 'Charge, focus, then a sharp upward release.',
  },
  {
    id: 'magnet',
    name: 'Magnet',
    color: 0x9db2ff,
    description: 'Magnetic arcs draw a neighbouring jewel close.',
  },
  {
    id: 'echo',
    name: 'Echo',
    color: 0x6de2c3,
    description: 'Concentric rings carry a rhythmic pulse.',
  },
  {
    id: 'guardian',
    name: 'Guardian',
    color: 0xaacbff,
    description: 'A protective dome, a crack, a glassy release.',
  },
];
/** Decorative fixed choreography only: no GameSession, commands, or gameplay outcomes. */
export class ConceptScene extends Phaser.Scene {
  capture = false;
  captureHeld = false;
  private elapsed = 0;
  override update(_time: number, delta: number): void {
    if (this.capture && this.busy && !this.captureHeld) {
      this.elapsed += delta;
      if (this.elapsed >= 270) {
        this.tweens.pauseAll();
        this.captureHeld = true;
      }
    }
  }
  resume(): void {
    this.capture = false;
    this.captureHeld = false;
    this.tweens.resumeAll();
  }
  ready = false;
  busy = false;
  private base!: Phaser.GameObjects.Container;
  private art: Phaser.GameObjects.GameObject[] = [];
  private pending = new Set<() => void>();
  private generation = 0;
  constructor(
    readonly name: SpecialName,
    private readonly preferences: Preferences,
    private readonly sfx: Sound,
  ) {
    super(`concept-${name}`);
  }
  create(): void {
    const resize = () => {
      const rect = this.game.canvas.parentElement?.getBoundingClientRect();
      if (!rect) return;
      const dpr = window.devicePixelRatio;
      const width = Math.round(rect.width * dpr),
        height = Math.round(rect.height * dpr);
      this.scale.resize(width, height);
      const zoom = Math.min(width / 320, height / 220);
      this.cameras.main
        .setViewport(0, 0, width, height)
        .setZoom(zoom)
        .setOrigin(0, 0)
        .setScroll((320 - width / zoom) / 2, (220 - height / zoom) / 2);
    };
    const observer = new ResizeObserver(resize);
    if (this.game.canvas.parentElement) observer.observe(this.game.canvas.parentElement);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => observer.disconnect());
    resize();
    bakeTextures(this, window.devicePixelRatio);
    const c = this.concept;
    this.add.image(160, 120, 'dot').setTint(c.color).setDisplaySize(260, 180).setAlpha(0.08);
    this.base = this.add.container(160, 128);
    const index = ['spark', 'nova', 'beam', 'magnet', 'echo', 'guardian'].indexOf(this.name);
    const styles = [2, 4, 3, 4, 1, 3];
    this.base.add(this.add.image(0, 0, `crystal-${styles[index] ?? 0}-1`).setDisplaySize(72, 72));
    const mark = this.add.graphics().lineStyle(3, 0xffffff).fillStyle(0xffffff);
    if (this.name === 'spark' || this.name === 'nova') {
      const points = this.name === 'spark' ? 4 : 6;
      mark.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const a = (i * Math.PI) / points - Math.PI / 2,
          r = i % 2 ? 6 : 20;
        if (i === 0) mark.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else mark.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      mark.closePath().fillPath();
    } else if (this.name === 'beam') {
      for (const y of [-6, 8])
        mark
          .beginPath()
          .moveTo(-12, y + 6)
          .lineTo(0, y - 7)
          .lineTo(12, y + 6)
          .strokePath();
    } else if (this.name === 'magnet') {
      mark
        .lineStyle(6, 0xffffff)
        .beginPath()
        .moveTo(-12, -15)
        .lineTo(-12, 5)
        .arc(0, 5, 12, Math.PI, 0, true)
        .lineTo(12, -15)
        .strokePath();
      mark.lineStyle(3, 0x152334).lineBetween(-16, -7, -8, -7).lineBetween(8, -7, 16, -7);
    } else if (this.name === 'echo') {
      for (const r of [5, 12, 20]) mark.strokeCircle(0, 0, r);
    } else {
      mark
        .beginPath()
        .moveTo(-16, -16)
        .lineTo(16, -16)
        .lineTo(14, 4)
        .lineTo(0, 20)
        .lineTo(-14, 4)
        .closePath()
        .strokePath();
      mark.beginPath().moveTo(-8, 0).lineTo(-1, 7).lineTo(9, -7).strokePath();
    }
    this.base.add(mark);
    this.add.text(16, 16, `0${CONCEPTS.findIndex((c) => c.id === this.name) + 1} / CONCEPT`, {
      fontFamily: 'Manrope Variable',
      fontSize: '9px',
      color: '#7894a1',
    });
    this.ready = true;
  }
  private get concept() {
    const c = CONCEPTS.find((c) => c.id === this.name);
    if (!c) throw Error('Unknown concept');
    return c;
  }
  cancel(): void {
    this.generation++;
    this.tweens.killAll();
    for (const resolve of this.pending) resolve();
    this.pending.clear();
    for (const art of this.art) art.destroy();
    this.art = [];
    this.base?.setScale(1).setAlpha(1);
    this.busy = false;
  }
  private tween(
    targets: object | object[],
    values: Record<string, number>,
    duration: number,
  ): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        this.pending.delete(done);
        resolve();
      };
      this.pending.add(done);
      this.tweens.add({ targets, ...values, duration, ease: 'Sine.easeOut', onComplete: done });
    });
  }
  private keep<T extends Phaser.GameObjects.GameObject>(item: T): T {
    this.art.push(item);
    return item;
  }
  private ring(radius: number, alpha = 0.8): Phaser.GameObjects.Arc {
    return this.keep(
      this.add
        .circle(160, 128, radius)
        .setStrokeStyle(3, this.concept.color, alpha)
        .setBlendMode('ADD'),
    );
  }
  private fragments(x: number, y: number, count: number, duration: number): Promise<void>[] {
    return Array.from({ length: count }, (_, i) => {
      const angle = (i * Math.PI * 2) / count;
      const shard = this.keep(
        this.add
          .image(x, y, 'shard')
          .setTint(this.concept.color)
          .setScale(0.16 + (i % 3) * 0.05)
          .setBlendMode('ADD'),
      );
      return this.tween(
        shard,
        {
          x: x + Math.cos(angle) * (46 + (i % 4) * 12),
          y: y + Math.sin(angle) * 65,
          angle: 100,
          alpha: 0,
          scale: 0.02,
        },
        duration,
      );
    });
  }
  async play(): Promise<void> {
    if (!this.ready || this.busy) return;
    this.cancel();
    this.busy = true;
    this.elapsed = 0;
    const generation = this.generation;
    const mode = this.preferences.value.animation;
    const reduced = mode === 'reduced' || this.preferences.value.effects === 'reduced';
    const factor = mode === 'turbo' ? 1 / 1.6 : 1;
    const t = (ms: number) => ms * factor;
    this.sfx.play(this.name);
    try {
      if (reduced) {
        const outline = this.ring(49);
        await this.tween(outline, { alpha: 0 }, 150);
        return;
      }
      const halo = this.keep(
        this.add
          .image(160, 128, 'dot')
          .setTint(this.concept.color)
          .setBlendMode('ADD')
          .setDisplaySize(80, 80)
          .setAlpha(0),
      );
      await Promise.all([
        this.tween(halo, { alpha: 0.6, displayWidth: 160, displayHeight: 160 }, t(160)),
        this.tween(this.base, { scale: 1.08 }, t(160)),
      ]);
      if (generation !== this.generation) return;
      const effects: Promise<void>[] = [
        this.tween(halo, { alpha: 0 }, t(600)),
        this.tween(this.base, { scale: 1 }, t(280)),
      ];
      if (this.name === 'spark') {
        const star = this.keep(this.add.graphics().setBlendMode('ADD'));
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          star
            .lineStyle(i % 2 ? 2 : 4, 0xffe6a5)
            .beginPath()
            .moveTo(160 + Math.cos(a) * 38, 128 + Math.sin(a) * 38)
            .lineTo(160 + Math.cos(a + 0.07) * 64, 128 + Math.sin(a + 0.07) * 64)
            .lineTo(160 + Math.cos(a) * 90, 128 + Math.sin(a) * 90)
            .strokePath();
        }
        effects.push(
          this.tween(star, { alpha: 0 }, t(470)),
          ...this.fragments(160, 128, 20, t(550)),
        );
      } else if (this.name === 'nova') {
        const ring = this.ring(24);
        effects.push(this.tween(ring, { scale: 3.8, alpha: 0 }, t(480)));
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4,
            x = 160 + Math.cos(a) * 88,
            y = 128 + Math.sin(a) * 68;
          const neighbour = this.keep(
            this.add.image(x, y, `crystal-${i % 5}-1`).setDisplaySize(27, 27),
          );
          effects.push(
            this.tween(neighbour, { alpha: 0, scale: 0.05 }, t(250)),
            ...this.fragments(x, y, 6, t(520)),
          );
        }
      } else if (this.name === 'beam') {
        const beam = this.keep(
          this.add.rectangle(160, 95, 13, 140, 0xeaffff).setOrigin(0.5, 1).setBlendMode('ADD'),
        );
        const glow = this.keep(
          this.add
            .rectangle(160, 95, 36, 140, 0x64dfff, 0.35)
            .setOrigin(0.5, 1)
            .setBlendMode('ADD'),
        );
        effects.push(
          this.tween(beam, { alpha: 0, scaleX: 0.2 }, t(440)),
          this.tween(glow, { alpha: 0 }, t(540)),
          ...this.fragments(160, 52, 12, t(500)),
        );
      } else if (this.name === 'magnet') {
        const neighbour = this.keep(this.add.image(275, 128, 'crystal-3-1').setDisplaySize(48, 48));
        const arcs = this.keep(this.add.graphics().setBlendMode('ADD'));
        for (const dy of [-1, 1])
          arcs
            .lineStyle(2, 0xb4c7ff, 0.9)
            .beginPath()
            .moveTo(185, 128 + dy * 15)
            .lineTo(212, 128 + dy * 45)
            .lineTo(242, 128 + dy * 30)
            .lineTo(267, 128 + dy * 12)
            .strokePath();
        effects.push(
          this.tween(neighbour, { x: 218 }, t(400)).then(() => {
            if (generation === this.generation) this.sfx.play('land');
          }),
          this.tween(arcs, { alpha: 0 }, t(600)),
        );
      } else if (this.name === 'echo') {
        for (let i = 0; i < 3; i++) {
          const ring = this.ring(32 + i * 15);
          ring.setAlpha(1 - i * 0.2);
          effects.push(this.tween(ring, { scale: 2.2, alpha: 0 }, t(350 + i * 160)));
        }
      } else {
        const dome = this.keep(this.add.graphics().setBlendMode('ADD'));
        dome
          .fillStyle(0x92caff, 0.14)
          .fillCircle(160, 128, 72)
          .lineStyle(3, 0xc8e6ff, 0.9)
          .strokeCircle(160, 128, 72);
        await this.tween(dome, { alpha: 0.9 }, t(180));
        if (generation !== this.generation) return;
        dome
          .lineStyle(2, 0xffffff)
          .beginPath()
          .moveTo(160, 57)
          .lineTo(151, 99)
          .lineTo(174, 122)
          .lineTo(150, 148)
          .lineTo(167, 198)
          .strokePath();
        this.sfx.play('clear');
        effects.push(
          this.tween(dome, { alpha: 0, scale: 1.04 }, t(380)),
          ...this.fragments(160, 98, 22, t(450)),
        );
      }
      await Promise.all(effects);
    } finally {
      if (generation === this.generation) this.cancel();
    }
  }
}
