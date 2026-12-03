import type * as Phaser from 'phaser';
import type { SpecialKind } from '@prismline/game-contracts';
import type { LightPoint } from './special-effects';

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
type Image = Phaser.GameObjects.Image;
const CELL = 80;
/** Refraction spectrum, red to violet (matches the Prism light). */
const SPECTRUM = [0xff5a6e, 0xffad47, 0xfff26b, 0x6bff9e, 0x5ab8ff, 0xb57bff] as const;
const BOARD = { w: 640, h: 800 };

/** How each special's wave crosses the whole board. */
export type Sweep = 'radial' | 'implode' | 'across' | 'up' | 'down';
export const SWEEP: Record<SpecialKind, Sweep> = {
  spark: 'radial',
  surge: 'radial',
  bounty: 'radial',
  nova: 'radial',
  prism: 'radial',
  beam: 'up',
  drill: 'up',
  comet: 'across',
  magnet: 'implode',
  guardian: 'down',
};

const REACH = Math.hypot(BOARD.w, BOARD.h);

/** The name a special shouts as it fires. */
export const CALLOUT: Record<SpecialKind, string> = {
  spark: 'SPARK',
  surge: 'SURGE',
  bounty: 'BOUNTY',
  nova: 'NOVA',
  prism: 'PRISM',
  beam: 'BEAM',
  drill: 'DRILL',
  comet: 'COMET',
  magnet: 'MAGNET',
  guardian: 'GUARDIAN',
};

/** 0..1: how far along its path the wave front must travel to reach `at`. */
export function arrival(sweep: Sweep, origin: LightPoint, at: LightPoint): number {
  const radial = Math.min(
    1,
    Math.max(0, (Math.hypot(at.x - origin.x, at.y - origin.y) - 12) / REACH),
  );
  if (sweep === 'radial') return radial;
  if (sweep === 'implode') return 1 - radial;
  if (sweep === 'across') return Math.min(1, Math.max(0, at.x / BOARD.w));
  if (sweep === 'up') return Math.min(1, Math.max(0, (origin.y - at.y) / Math.max(CELL, origin.y)));
  return Math.min(1, Math.max(0, at.y / BOARD.h));
}

/**
 * Particle and sprite layers that give each special its own physical signature on top
 * of the transcript-driven light frames: a blast throws debris, a beam lifts sparks,
 * a comet sheds embers, coins fall under gravity. Everything is fire-and-forget and
 * sized to the effect's own light duration, so turn timing is unchanged; `reduced`
 * thins the particles, and the caller skips the layer entirely for reduced motion.
 */
export class SpecialBursts {
  private readonly sparks: Emitter;
  private readonly glints: Emitter;
  private readonly debris: Emitter;
  private readonly coins: Emitter;
  private readonly live = new Set<Phaser.GameObjects.GameObject>();
  private jolt: { k: number } | null = null;
  private readonly timers = new Set<Phaser.Time.TimerEvent>();
  /** Progress clocks behind drawn effects; killed with the turn (Graphics have no tween). */
  private readonly clocks = new Set<{ p: number }>();
  private waveUntil = 0;
  /** The callout of the wave in flight; a chained special joins its name to it. */
  private called: { text: Phaser.GameObjects.Text; names: string[] } | null = null;
  private shift = { x: 0, y: 0 };
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly board: Phaser.GameObjects.Container,
  ) {
    const emitter = (
      texture: string,
      config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig,
    ) => {
      const e = scene.add.particles(0, 0, texture, { emitting: false, ...config });
      board.add(e);
      return e;
    };
    this.sparks = emitter('dot', {
      maxParticles: 220,
      lifespan: { min: 380, max: 620 },
      speed: { min: 160, max: 520 },
      gravityY: 900,
      scale: { start: 0.22, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: 'SCREEN',
    });
    this.glints = emitter('glint', {
      maxParticles: 80,
      lifespan: { min: 420, max: 640 },
      speed: { min: 60, max: 260 },
      scale: { start: 0.5, end: 0 },
      rotate: { start: 0, end: 180 },
      alpha: { start: 1, end: 0 },
      blendMode: 'SCREEN',
    });
    this.debris = emitter('shard', {
      maxParticles: 120,
      lifespan: { min: 480, max: 760 },
      speed: { min: 260, max: 640 },
      gravityY: 1600,
      scale: { min: 0.16, max: 0.34 },
      rotate: { start: -200, end: 520, random: true },
      alpha: { start: 1, end: 0, ease: 'Quad.easeIn' },
      blendMode: 'SCREEN',
    });
    this.coins = emitter('coin', {
      maxParticles: 40,
      lifespan: { min: 650, max: 900 },
      speed: { min: 380, max: 620 },
      angle: { min: 235, max: 305 },
      gravityY: 2200,
      scaleX: { start: 0.34, end: 0.06, ease: 'Sine.easeInOut' },
      scaleY: 0.34,
      alpha: { start: 1, end: 0, ease: 'Quad.easeIn' },
    });
  }

  private get all(): Emitter[] {
    return [this.sparks, this.glints, this.debris, this.coins];
  }

  private top(...emitters: Emitter[]): void {
    for (const e of emitters) this.board.bringToTop(e);
  }

  private burst(
    e: Emitter,
    count: number,
    at: LightPoint,
    tint: number,
    angle?: [number, number],
  ): void {
    e.setParticleTint(tint);
    if (angle) e.ops.angle.loadConfig({ angle: { min: angle[0], max: angle[1] } });
    else e.ops.angle.loadConfig({ angle: { min: 0, max: 360 } });
    e.explode(count, at.x, at.y);
  }

  /** A short-lived additive sprite tween; removed on completion. */
  private flare(
    texture: string,
    at: LightPoint,
    tint: number,
    from: { sx: number; sy: number; alpha: number },
    to: { sx: number; sy: number },
    duration: number,
    delay = 0,
  ): Image {
    const image = this.scene.add
      .image(at.x, at.y, texture)
      .setBlendMode('SCREEN')
      .setTint(tint)
      .setScale(from.sx, from.sy)
      .setAlpha(delay ? 0 : from.alpha);
    this.board.add(image);
    this.live.add(image);
    this.scene.tweens.add({
      targets: image,
      scaleX: to.sx,
      scaleY: to.sy,
      alpha: { from: from.alpha, to: 0 },
      delay,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.live.delete(image);
        image.destroy();
      },
    });
    return image;
  }

  private n(count: number, reduced: boolean): number {
    return Math.max(1, Math.round(reduced ? count * 0.3 : count));
  }

  /** Nova: a white-hot flash, a filled shock disc, a ring front, debris and a camera kick. */
  nova(
    center: LightPoint,
    w: number,
    h: number,
    color: number,
    d: number,
    reduced: boolean,
    shake: number,
  ): void {
    this.flare(
      'dot',
      center,
      0xffffff,
      { sx: 0.6, sy: 0.6, alpha: 1 },
      { sx: 3.2, sy: 3.2 },
      d * 0.5,
    );
    this.flare('dot', center, color, { sx: 1, sy: 1, alpha: 0.85 }, { sx: w / 26, sy: h / 26 }, d);
    this.flare(
      'ring',
      center,
      color,
      { sx: 0.4, sy: 0.4, alpha: 1 },
      { sx: w / 54, sy: h / 54 },
      d,
    );
    this.flare(
      'ring',
      center,
      0xffffff,
      { sx: 0.3, sy: 0.3, alpha: 0.8 },
      { sx: w / 70, sy: h / 70 },
      d,
      d * 0.15,
    );
    this.top(...this.all);
    this.burst(this.debris, this.n(34, reduced), center, color);
    this.burst(this.sparks, this.n(40, reduced), center, 0xffd2ec);
    this.burst(this.glints, this.n(10, reduced), center, 0xffffff);
    if (shake && !reduced) this.kick(shake);
  }

  /** A delayed stage of an effect; cancelled with the turn so it never fires into a cleared board. */
  private later(ms: number, run: () => void): void {
    const timer = this.scene.time.delayedCall(ms, () => {
      this.timers.delete(timer);
      run();
    });
    this.timers.add(timer);
  }

  /** A short board jolt (the camera would slide the canvas off the page backdrop). */
  private kick(duration: number, amplitude = 5): void {
    this.settle();
    const jolt = { k: 0 };
    this.jolt = jolt;
    this.scene.tweens.add({
      targets: jolt,
      k: 1,
      duration: duration * 1.6,
      onUpdate: () => {
        const fade = 1 - jolt.k;
        // Relative offsets, so a resize during the jolt keeps its own position.
        this.offset(
          Math.sin(jolt.k * 40) * amplitude * fade,
          Math.cos(jolt.k * 33) * amplitude * 0.8 * fade,
        );
      },
      onComplete: () => this.settle(),
    });
  }

  private offset(x: number, y: number): void {
    this.board.setPosition(this.board.x + x - this.shift.x, this.board.y + y - this.shift.y);
    this.shift = { x, y };
  }

  private settle(): void {
    if (this.jolt) this.scene.tweens.killTweensOf(this.jolt);
    this.jolt = null;
    this.offset(0, 0);
  }

  /**
   * The whole board answers a special: a short coloured flash, a glowing board edge,
   * a wave front crossing the board in the special's own direction, and every jewel
   * catching the light as the front reaches it. A chained (depth-2) special is softer.
   */
  boardWave(
    kind: SpecialKind,
    origin: LightPoint,
    color: number,
    jewels: readonly LightPoint[],
    d: number,
    reduced: boolean,
    depth: 1 | 2,
  ): void {
    const sweep = SWEEP[kind];
    const travel = d * 1.25;
    const strength = depth === 1 ? 1 : 0.6;
    const centre = { x: BOARD.w / 2, y: BOARD.h / 2 };
    // Specials in one wave fire together: the first owns the flash, edge and glints,
    // the rest add only their fronts, so washes never stack over the board.
    const now = this.scene.time.now;
    const lead = now >= this.waveUntil;
    if (lead) this.waveUntil = now + travel;
    if (!reduced && lead) {
      this.flare(
        'dot',
        centre,
        color,
        { sx: 22, sy: 26, alpha: 0.34 * strength },
        { sx: 26, sy: 30 },
        d,
      );
      this.edge(color, travel * 1.3, strength);
      // Every special lands with a jolt; a Nova adds its own, stronger one.
      if (kind !== 'nova') this.kick(d * 0.6, 3 * strength);
    }
    this.callout(kind, color, d, reduced, lead);
    // The wave front.
    if (sweep === 'radial' || sweep === 'implode') {
      // A crisp, drawn front (a scaled ring texture blurs at board size).
      this.front(origin, color, travel, strength, (p) =>
        sweep === 'radial' ? 12 + p * REACH : REACH * (1 - p) + 12,
      );
    } else {
      const across = sweep === 'across';
      const start = across
        ? { x: 0, y: centre.y }
        : { x: centre.x, y: sweep === 'up' ? origin.y : 0 };
      const front = this.flare(
        'dot',
        start,
        color,
        across
          ? { sx: 1.4, sy: BOARD.h / 40, alpha: 0.8 * strength }
          : { sx: BOARD.w / 40, sy: 1.4, alpha: 0.8 * strength },
        across ? { sx: 1.4, sy: BOARD.h / 40 } : { sx: BOARD.w / 40, sy: 1.4 },
        travel,
      );
      this.scene.tweens.add({
        targets: front,
        ...(across ? { x: BOARD.w } : { y: sweep === 'up' ? 0 : BOARD.h }),
        duration: travel,
        ease: 'Sine.easeOut',
      });
    }
    // Each jewel lights up as the front passes.
    const glints = !lead ? [] : reduced ? jewels.slice(0, 8) : jewels;
    glints.forEach((at, i) => {
      const tint = kind === 'prism' ? (SPECTRUM[i % SPECTRUM.length] ?? color) : color;
      // Every front eases out (Sine), so invert the easing to glint as the front arrives.
      const delay = ((Math.asin(arrival(sweep, origin, at)) * 2) / Math.PI) * travel;
      this.flare(
        'dot',
        at,
        tint,
        { sx: 0.5, sy: 0.4, alpha: 0.75 * strength },
        { sx: 1.5, sy: 1 },
        d * 0.9,
        delay,
      );
      this.flare(
        'glint',
        { x: at.x - 18, y: at.y - 14 },
        0xffffff,
        { sx: 0.05, sy: 0.05, alpha: strength },
        { sx: 0.4, sy: 0.4 },
        d * 0.8,
        delay,
      );
    });
  }

  /** An expanding (or collapsing) circular front with a soft trailing glow. */
  private front(
    at: LightPoint,
    color: number,
    duration: number,
    strength: number,
    radius: (p: number) => number,
  ): void {
    const g = this.scene.add.graphics().setBlendMode('SCREEN');
    this.board.add(g);
    this.live.add(g);
    const clock = { p: 0 };
    this.clocks.add(clock);
    this.scene.tweens.add({
      targets: clock,
      p: 1,
      duration,
      ease: 'Sine.easeOut',
      onUpdate: () => {
        g.clear();
        const r = radius(clock.p),
          fade = (1 - clock.p * 0.7) * strength;
        for (const [width, c, alpha, lag] of [
          [34, color, 0.12, 22],
          [14, color, 0.35, 8],
          [5, color, 0.8, 0],
          [2, 0xffffff, 0.9, 0],
        ] as const)
          g.lineStyle(width, c, alpha * fade).strokeCircle(at.x, at.y, Math.max(1, r - lag));
      },
      onComplete: () => {
        this.clocks.delete(clock);
        this.live.delete(g);
        g.destroy();
      },
    });
  }

  /** A glowing frame around the board that fades out. */
  private edge(color: number, duration: number, strength: number): void {
    const g = this.scene.add.graphics().setBlendMode('SCREEN');
    this.board.add(g);
    this.live.add(g);
    const clock = { p: 0 };
    this.clocks.add(clock);
    this.scene.tweens.add({
      targets: clock,
      p: 1,
      duration,
      onUpdate: () => {
        g.clear();
        const fade = (1 - clock.p) * strength;
        for (const [width, alpha] of [
          [26, 0.18],
          [12, 0.4],
          [4, 0.9],
        ] as const)
          g.lineStyle(width, color, alpha * fade).strokeRect(0, 0, BOARD.w, BOARD.h);
      },
      onComplete: () => {
        this.clocks.delete(clock);
        this.live.delete(g);
        g.destroy();
      },
    });
  }

  /** Beam: a column of light per marked column, with sparks streaming up it. */
  beam(
    columns: readonly number[],
    fromY: number,
    toY: number,
    color: number,
    d: number,
    reduced: boolean,
  ): void {
    const span = Math.max(CELL, fromY - toY);
    for (const column of columns) {
      const x = (column + 0.5) * CELL;
      const mid = { x, y: (fromY + toY) / 2 };
      this.flare(
        'dot',
        mid,
        color,
        { sx: 0.9, sy: span / 50, alpha: 0.75 },
        { sx: 1.6, sy: span / 46 },
        d * 1.2,
      );
      this.flare(
        'dot',
        mid,
        0xffffff,
        { sx: 0.25, sy: span / 60, alpha: 0.9 },
        { sx: 0.05, sy: span / 60 },
        d,
      );
      this.top(this.sparks, this.glints);
      for (let k = 0; k < 4; k++)
        this.burst(
          this.sparks,
          this.n(6, reduced),
          { x, y: fromY - (span * k) / 4 },
          color,
          [258, 282],
        );
      this.burst(this.glints, this.n(4, reduced), { x, y: toY }, 0xffffff);
    }
  }

  /** Comet: a hot head racing along the row, shedding embers that fall away. */
  comet(y: number, color: number, d: number, reduced: boolean): void {
    const head = this.flare(
      'dot',
      { x: 0, y },
      0xffffff,
      { sx: 0.9, sy: 0.7, alpha: 1 },
      { sx: 0.9, sy: 0.7 },
      d * 1.1,
    );
    this.scene.tweens.add({ targets: head, x: 660, duration: d, ease: 'Sine.easeIn' });
    this.top(this.sparks, this.glints);
    const steps = reduced ? 3 : 10;
    for (let i = 0; i < steps; i++)
      this.later((d * i) / steps, () => {
        const at = { x: 660 * ((i + 0.5) / steps), y };
        this.burst(this.sparks, 5, at, color, [150, 210]);
        if (i % 3 === 0) this.burst(this.glints, 1, at, 0xffffff);
      });
  }

  /** Drill: grit sprays back from the bit as it starts, and the impact blows out debris. */
  drill(
    bores: readonly { from: LightPoint; to: LightPoint }[],
    color: number,
    d: number,
    reduced: boolean,
  ): void {
    this.top(this.sparks, this.debris);
    for (const { from, to } of bores) {
      this.burst(this.sparks, this.n(10, reduced), from, color);
      this.later(d * 0.7, () => {
        this.burst(this.debris, this.n(16, reduced), to, color);
        this.burst(this.sparks, this.n(16, reduced), to, 0xe9fff6);
        this.flare(
          'ring',
          to,
          color,
          { sx: 0.3, sy: 0.3, alpha: 1 },
          { sx: 1.6, sy: 1.6 },
          d * 0.6,
        );
      });
    }
  }

  /** Prism: the stone splits light into a rainbow, and each target catches a spectrum burst. */
  prism(origin: LightPoint, targets: readonly LightPoint[], d: number, reduced: boolean): void {
    this.top(this.sparks, this.glints);
    SPECTRUM.forEach((color, i) => {
      this.flare(
        'ring',
        origin,
        color,
        { sx: 0.3, sy: 0.3, alpha: 0.9 },
        { sx: 1.4 + i * 0.25, sy: 1.4 + i * 0.25 },
        d,
        i * 25,
      );
      this.burst(this.sparks, this.n(5, reduced), origin, color);
    });
    this.later(d * 0.6, () => {
      for (const target of targets)
        SPECTRUM.forEach((color) => this.burst(this.glints, reduced ? 0 : 1, target, color));
    });
  }

  /** Spark: a golden starburst; Surge: crackling arcs and rings; Bounty: a coin fountain. */
  bonus(
    kind: 'spark' | 'surge' | 'bounty' | 'resonance',
    at: LightPoint,
    color: number,
    d: number,
    reduced: boolean,
  ): void {
    this.top(...this.all);
    if (kind === 'spark') {
      this.flare(
        'glint',
        at,
        0xffffff,
        { sx: 0.3, sy: 0.3, alpha: 1 },
        { sx: 1.8, sy: 1.8 },
        d * 1.4,
      );
      this.burst(this.glints, this.n(14, reduced), at, color);
      this.burst(this.sparks, this.n(28, reduced), at, 0xffe9a0);
    } else if (kind === 'surge') {
      for (let i = 0; i < 3; i++)
        this.flare(
          'ring',
          at,
          color,
          { sx: 0.3, sy: 0.18, alpha: 1 },
          { sx: 2.6, sy: 1.1 },
          d * 1.4,
          i * d * 0.25,
        );
      this.arcs(at, color, d * 1.6);
      this.burst(this.sparks, this.n(24, reduced), at, color);
    } else if (kind === 'bounty') {
      this.flare('dot', at, color, { sx: 0.8, sy: 0.8, alpha: 0.9 }, { sx: 2.4, sy: 2.4 }, d * 1.4);
      this.burst(this.coins, this.n(14, reduced), at, 0xffffff, [235, 305]);
      this.burst(this.glints, this.n(6, reduced), at, 0xffefb0);
    } else {
      this.flare('ring', at, color, { sx: 0.4, sy: 0.4, alpha: 1 }, { sx: 3.2, sy: 3.2 }, d * 1.6);
      SPECTRUM.forEach((c) => this.burst(this.glints, reduced ? 0 : 2, at, c));
    }
  }

  /** Jagged lightning arcs that flicker outward from the stone. */
  private arcs(at: LightPoint, color: number, d: number): void {
    const g = this.scene.add.graphics().setBlendMode('SCREEN');
    this.board.add(g);
    this.live.add(g);
    const clock = { p: 0 };
    this.clocks.add(clock);
    this.scene.tweens.add({
      targets: clock,
      p: 1,
      duration: d,
      onUpdate: () => {
        g.clear();
        const frame = Math.floor(clock.p * 12);
        for (let k = 0; k < 6; k++) {
          const angle = (k / 6) * Math.PI * 2 + frame * 0.7;
          const reach = 30 + clock.p * 90;
          let x = at.x,
            y = at.y;
          g.lineStyle(5, color, (1 - clock.p) * 0.9)
            .beginPath()
            .moveTo(x, y);
          for (let s = 1; s <= 4; s++) {
            const jitter = (((k * 7 + s * 13 + frame * 5) % 11) - 5) * 3;
            x = at.x + Math.cos(angle) * ((reach * s) / 4) - Math.sin(angle) * jitter;
            y = at.y + Math.sin(angle) * ((reach * s) / 4) + Math.cos(angle) * jitter;
            g.lineTo(x, y);
          }
          g.strokePath();
        }
      },
      onComplete: () => {
        this.clocks.delete(clock);
        this.live.delete(g);
        g.destroy();
      },
    });
  }

  /** Magnet: motes are drawn in from all around toward the anchor. */
  magnet(anchor: LightPoint, color: number, d: number, reduced: boolean): void {
    this.top(this.sparks);
    const count = reduced ? 4 : 14;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const from = { x: anchor.x + Math.cos(angle) * 150, y: anchor.y + Math.sin(angle) * 70 };
      const mote = this.flare(
        'dot',
        from,
        color,
        { sx: 0.28, sy: 0.28, alpha: 1 },
        { sx: 0.1, sy: 0.1 },
        d,
      );
      this.scene.tweens.add({
        targets: mote,
        x: anchor.x,
        y: anchor.y,
        duration: d,
        ease: 'Cubic.easeIn',
      });
    }
    this.flare('ring', anchor, color, { sx: 2.2, sy: 1.2, alpha: 0.2 }, { sx: 0.3, sy: 0.2 }, d);
  }

  /** Guardian: a shield dome blooms when it charges, and sweeps the top row when spent. */
  guardian(at: LightPoint, color: number, d: number, reduced: boolean, save: boolean): void {
    this.top(this.glints, this.sparks);
    if (save) {
      for (let i = 0; i < 8; i++)
        this.flare(
          'dot',
          { x: 40 + i * 80, y: 40 },
          color,
          { sx: 0.4, sy: 0.4, alpha: 0.9 },
          { sx: 2, sy: 1.6 },
          d,
          i * d * 0.08,
        );
      for (let i = 0; i < (reduced ? 3 : 8); i++)
        this.burst(this.glints, 2, { x: 40 + i * 80, y: 40 }, 0xffffff);
      return;
    }
    this.flare('ring', at, color, { sx: 0.3, sy: 0.3, alpha: 1 }, { sx: 2.4, sy: 2.4 }, d * 1.5);
    this.flare('dot', at, color, { sx: 0.6, sy: 0.6, alpha: 0.8 }, { sx: 2.8, sy: 2.8 }, d * 1.5);
    this.burst(this.glints, this.n(8, reduced), at, 0xffffff, [240, 300]);
  }

  /**
   * The special's name punches onto the board in its colour. Specials fired in the
   * same wave join one callout ("NOVA + COMET") instead of stacking labels.
   */
  private callout(
    kind: SpecialKind,
    color: number,
    d: number,
    reduced: boolean,
    lead: boolean,
  ): void {
    const name = CALLOUT[kind];
    const current = this.called;
    if (!lead && current?.text.active) {
      if (!current.names.includes(name) && current.names.length < 3) {
        current.names.push(name);
        current.text.setText(`${current.names.join(' + ')}!`);
      }
      return;
    }
    const hex = `#${color.toString(16).padStart(6, '0')}`;
    const text = this.scene.add
      .text(BOARD.w / 2, BOARD.h * 0.42, `${name}!`, {
        fontFamily: 'Manrope, sans-serif',
        fontSize: '58px',
        fontStyle: '800',
        color: '#ffffff',
        stroke: hex,
        strokeThickness: 9,
        shadow: { color: hex, blur: 24, fill: true, stroke: true, offsetX: 0, offsetY: 0 },
      })
      .setOrigin(0.5)
      .setScale(reduced ? 1 : 0.3)
      .setAlpha(reduced ? 0 : 1);
    this.board.add(text);
    this.live.add(text);
    this.called = { text, names: [name] };
    this.scene.tweens.add({
      targets: text,
      ...(reduced ? { alpha: 1 } : { scale: 1 }),
      duration: d * 0.45,
      ease: reduced ? 'Linear' : 'Back.easeOut',
    });
    this.scene.tweens.add({
      targets: text,
      alpha: 0,
      y: text.y - (reduced ? 0 : 36),
      delay: d * 1.2,
      duration: d * 0.7,
      ease: 'Quad.easeIn',
      onComplete: () => {
        this.live.delete(text);
        text.destroy();
        if (this.called?.text === text) this.called = null;
      },
    });
  }

  /**
   * A cleared jewel breaks into real pieces of its own glass, which spin away and
   * fall under gravity. Pieces are crops of the jewel's texture, so they match it.
   */
  shatterGlass(sprite: Image, d: number, reduced: boolean): void {
    const frame = sprite.frame;
    const cells = Math.max(1, Math.round(sprite.displayWidth / CELL));
    const cols = cells * (reduced ? 1 : 2),
      rows = reduced ? 1 : 2;
    const fw = frame.width / cols,
      fh = frame.height / rows;
    const sx = sprite.displayWidth / frame.width,
      sy = sprite.displayHeight / frame.height;
    const centre = sprite.x + sprite.displayWidth / 2;
    const pieces: { image: Image; x: number; y: number; vx: number; vy: number; spin: number }[] =
      [];
    for (let col = 0; col < cols; col++)
      for (let row = 0; row < rows; row++) {
        const cx = (col + 0.5) * fw,
          cy = (row + 0.5) * fh;
        const image = this.scene.add
          .image(sprite.x + cx * sx, sprite.y + cy * sy, sprite.texture.key)
          .setOrigin(cx / frame.width, cy / frame.height)
          .setScale(sx, sy)
          .setCrop(col * fw, row * fh, fw, fh);
        this.board.add(image);
        this.live.add(image);
        const x = image.x,
          y = image.y;
        const spread = (x - centre) / Math.max(CELL, sprite.displayWidth / 2);
        pieces.push({
          image,
          x,
          y,
          vx: spread * 260 + (Math.random() - 0.5) * 160,
          vy: -240 - Math.random() * 220 - (row === 0 ? 80 : 0),
          spin: (Math.random() - 0.5) * 720,
        });
      }
    const clock = { p: 0 };
    this.clocks.add(clock);
    const life = d * 1.9;
    this.scene.tweens.add({
      targets: clock,
      p: 1,
      duration: life,
      onUpdate: () => {
        const s = (clock.p * life) / 1000;
        for (const piece of pieces)
          piece.image
            .setPosition(piece.x + piece.vx * s, piece.y + piece.vy * s + 900 * s * s)
            .setAngle(piece.spin * s)
            .setAlpha(1 - clock.p * clock.p);
      },
      onComplete: () => {
        this.clocks.delete(clock);
        for (const piece of pieces) {
          this.live.delete(piece.image);
          piece.image.destroy();
        }
      },
    });
  }

  freeze(value: boolean): void {
    for (const e of this.all)
      if (value) e.pause();
      else e.resume();
  }

  clear(): void {
    this.settle();
    for (const timer of this.timers) timer.remove(false);
    this.timers.clear();
    for (const clock of this.clocks) this.scene.tweens.killTweensOf(clock);
    this.clocks.clear();
    this.waveUntil = 0;
    this.called = null;
    this.freeze(false);
    for (const e of this.all) e.killAll();
    for (const item of this.live) {
      this.scene.tweens.killTweensOf(item);
      item.destroy();
    }
    this.live.clear();
  }

  destroy(): void {
    this.clear();
    for (const e of this.all) e.destroy();
  }
}
