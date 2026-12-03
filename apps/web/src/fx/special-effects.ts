import type * as Phaser from 'phaser';
import type { EffectArea } from '@prismline/game-contracts';
import { COLORS } from '../art/textures';

export interface LightPoint {
  x: number;
  y: number;
}
const CELL = 80;
const WHITE = 0xffffff;
/** Refraction spectrum for the Prism, red to violet. */
const SPECTRUM = [0xff5a6e, 0xffad47, 0xfff26b, 0x6bff9e, 0x5ab8ff, 0xb57bff] as const;

/** Drill travel: accelerates like a bit biting in, and arrives at 70 % so the impact can read. */
export function boreTravel(p: number): number {
  return p >= 0.7 ? 1 : (p / 0.7) ** 2;
}
/** A straight (control null) or quadratic-bent light path from a to b. */
export function lightPath(
  a: LightPoint,
  b: LightPoint,
  control: LightPoint | null,
  t: number,
): LightPoint {
  if (!control) return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * control.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * control.y + t * t * b.y,
  };
}
function tangent(a: LightPoint, b: LightPoint, control: LightPoint | null, t: number) {
  const c = control ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const x = 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x),
    y = 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y);
  const length = Math.hypot(x, y);
  return length ? { x: x / length, y: y / length } : { x: 0, y: 1 };
}

/**
 * Geometry is supplied by the transcript (area, targets); only light interpolation happens here.
 * Everything is drawn additively in layers (a wide soft halo, a coloured body and a white-hot
 * core) so each effect reads at phone size while the bars stay visible through it (B7, B10).
 */
export function drawTargetFrame(
  g: Phaser.GameObjects.Graphics,
  area: EffectArea,
  origin: LightPoint,
  targets: readonly LightPoint[],
  progress: number,
  reduced: boolean,
): void {
  g.clear();
  const p = reduced ? 1 : progress;
  const alpha = reduced
    ? 0.3 * Math.sin(progress * Math.PI)
    : progress < 0.7
      ? 1
      : 1 - ((progress - 0.7) / 0.3) * 0.8;
  const glow = (a: LightPoint, b: LightPoint, color: number, width: number, strength = 1) => {
    for (const [w, c, k] of [
      [width * 5, color, 0.16],
      [width * 2.6, color, 0.42],
      [width * 1.4, color, 0.95],
      [Math.max(1.5, width * 0.5), WHITE, 1],
    ] as const)
      g.lineStyle(w, c, alpha * k * strength).lineBetween(a.x, a.y, b.x, b.y);
  };
  const spot = (at: LightPoint, r: number, color: number, strength = 1) => {
    for (const [rr, c, k] of [
      [r * 3.6, color, 0.14],
      [r * 2.2, color, 0.32],
      [r * 1.3, color, 0.75],
      [r * 0.55, WHITE, 1],
    ] as const)
      g.fillStyle(c, alpha * k * strength).fillCircle(at.x, at.y, rr);
  };
  const spark = (at: LightPoint, amount: number, color: number) => {
    spot(at, 10 + amount * 8, color);
    const fade = alpha * (1 - amount * 0.5);
    for (let k = 0; k < 8; k++) {
      const angle = (k * Math.PI) / 4 + Math.PI / 8;
      const r0 = 6 + amount * 10,
        r1 = r0 + 12 + amount * 16;
      const x0 = at.x + Math.cos(angle) * r0,
        y0 = at.y + Math.sin(angle) * r0,
        x1 = at.x + Math.cos(angle) * r1,
        y1 = at.y + Math.sin(angle) * r1;
      g.lineStyle(3, color, fade).lineBetween(x0, y0, x1, y1);
      g.lineStyle(1, WHITE, fade).lineBetween(x0, y0, x1, y1);
    }
  };
  /** A light that travels a (possibly bent) path, drawn as glowing segments up to `travel`. */
  const trail = (
    a: LightPoint,
    b: LightPoint,
    control: LightPoint | null,
    travel: number,
    color: number,
    width: number,
    steps: number,
  ) => {
    let previous = a;
    for (let i = 1; i <= steps; i++) {
      const next = lightPath(a, b, control, (travel * i) / steps);
      glow(previous, next, color, width);
      previous = next;
    }
    return previous;
  };
  switch (area.shape) {
    case 'beam': {
      const color = 0x83eaff;
      const travel = Math.min(1, p / 0.6);
      const eased = 1 - (1 - travel) * (1 - travel);
      const target = area.fallback !== null ? targets[0] : undefined;
      if (target) {
        // ADR-0023: nothing in its column, so the beam rises and bends onto the nearest bar.
        const control = { x: origin.x, y: Math.max(20, Math.min(origin.y, target.y) - 120) };
        const head = trail(origin, target, control, eased, color, 6, 12);
        spot(head, 12, 0xc8faff);
        if (travel >= 1) spark(target, (p - 0.6) / 0.4, 0xc8faff);
        break;
      }
      const top = area.rows.length ? (Math.min(...area.rows) + 0.5) * CELL : origin.y;
      const y = origin.y + (top - origin.y) * eased;
      for (const column of area.columns) {
        const x = (column + 0.5) * CELL;
        // A column-wide shaft of light with a hot core travelling up the whole band.
        g.lineStyle(CELL * 0.7, color, alpha * 0.12).lineBetween(x, origin.y, x, y);
        glow({ x, y: origin.y }, { x, y }, color, 6);
        spot({ x, y }, 12, 0xc8faff);
      }
      break;
    }
    case 'box': {
      const color = 0xff8ac7;
      const center = { x: (area.xFrom + area.xTo + 1) * 40, y: (area.yFrom + area.yTo + 1) * 40 };
      const w = (area.xTo - area.xFrom + 1) * CELL,
        h = (area.yTo - area.yFrom + 1) * CELL;
      // 1. A bright core flash at the detonation point.
      const flash = p < 0.3 ? 1 - p / 0.3 : 0;
      if (flash > 0) spot(center, 20 + 40 * flash, 0xffd2ec, flash);
      // 2. A shock front expanding to the area edge, with energy falling off behind it.
      const ring = 1 - (1 - p) ** 3;
      for (const [scale, k] of [
        [0.9, 0.1],
        [0.7, 0.07],
      ] as const)
        g.fillStyle(color, alpha * k).fillEllipse(
          center.x,
          center.y,
          w * ring * scale,
          h * ring * scale,
        );
      for (const [width, c, k] of [
        [18, color, 0.18],
        [8, color, 0.5],
        [3, WHITE, 0.9],
      ] as const)
        g.lineStyle(width, c, alpha * k).strokeEllipse(center.x, center.y, w * ring, h * ring);
      // Radial shock streaks just behind the front.
      for (let k = 0; k < 8; k++) {
        const angle = (k * Math.PI) / 4 + Math.PI / 8;
        const cos = (Math.cos(angle) * w) / 2,
          sin = (Math.sin(angle) * h) / 2;
        g.lineStyle(2, 0xffc2e4, alpha * 0.55).lineBetween(
          center.x + cos * ring * 0.62,
          center.y + sin * ring * 0.62,
          center.x + cos * ring * 0.94,
          center.y + sin * ring * 0.94,
        );
      }
      // 3. Each bar inside lights up as the front passes it.
      for (const target of targets) {
        const d = Math.hypot((target.x - center.x) / (w / 2), (target.y - center.y) / (h / 2));
        if (ring >= d) spot(target, 16, 0xffd2ec, Math.max(0.3, 1 - (ring - d)));
      }
      break;
    }
    case 'row': {
      if (area.row === null) break;
      const x = 640 * p,
        y = (area.row + 0.5) * CELL;
      const line = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        color: number,
        width: number,
      ) => {
        for (const [w, k] of [
          [width * 5, 0.05],
          [width * 2, 0.15],
          [width, 0.7],
        ] as const)
          g.lineStyle(w, color, alpha * 0.85 * k).lineBetween(x1, y1, x2, y2);
      };
      line(Math.max(0, x - 220), y, x, y, 0xd3c2ff, 5);
      for (const [r, k] of [
        [22, 0.04],
        [12, 0.13],
        [5, 0.7],
      ] as const)
        g.fillStyle(0xf0dfff, alpha * 0.85 * k).fillCircle(x, y, r);
      for (let i = 1; i < 4; i++)
        line(Math.max(0, x - 180 - i * 20), y + i * 5, x - 15, y + i * 2, 0xb1b6ff, 1);
      break;
    }
    case 'drill': {
      const color = 0x87f4ce;
      const travel = boreTravel(p);
      const impact = p >= 0.7 ? (p - 0.7) / 0.3 : 0;
      const bores: { from: LightPoint; to: LightPoint; control: LightPoint | null }[] = [];
      const fallback = area.fallback !== null ? targets[0] : undefined;
      if (fallback)
        // ADR-0023: nothing in its columns, so the bore curves onto the nearest bar.
        bores.push({ from: origin, to: fallback, control: { x: origin.x, y: fallback.y } });
      else
        for (const hit of area.hits) {
          if (hit.row === null) continue;
          const x = (hit.column + 0.5) * CELL;
          // Travels from the Drill's row to the hit, up or down as the transcript says.
          bores.push({
            from: { x, y: origin.y },
            to: { x, y: (hit.row + 0.5) * CELL },
            control: null,
          });
        }
      for (const { from, to, control } of bores) {
        const head = trail(from, to, control, travel, color, 4, control ? 12 : 4);
        const dir = tangent(from, to, control, travel),
          n = { x: -dir.y, y: dir.x };
        // Spinning chevrons behind the bit, pointing the way it travels.
        const travelled = Math.hypot(head.x - from.x, head.y - from.y);
        for (let i = 0; i < 4; i++) {
          const d = 14 * (i + 1) + ((p * 70) % 14);
          if (d > travelled) break;
          const m = { x: head.x - dir.x * d, y: head.y - dir.y * d };
          for (const side of [1, -1]) {
            const ax = m.x - dir.x * 8 + n.x * 10 * side,
              ay = m.y - dir.y * 8 + n.y * 10 * side;
            g.lineStyle(3, 0x9cffdc, alpha * (0.9 - i * 0.18)).lineBetween(ax, ay, m.x, m.y);
          }
        }
        // The bit: a glowing wedge with its tip ahead of the head.
        spot(head, 9, 0xc6ffe5);
        g.fillStyle(0xe9fff6, alpha).fillTriangle(
          head.x + dir.x * 14,
          head.y + dir.y * 14,
          head.x - dir.x * 6 + n.x * 9,
          head.y - dir.y * 6 + n.y * 9,
          head.x - dir.x * 6 - n.x * 9,
          head.y - dir.y * 6 - n.y * 9,
        );
        if (impact > 0) spark(to, impact, 0xc6ffe5);
      }
      break;
    }
    case 'style': {
      const tint = parseInt(COLORS[(area.styleId ?? 0) % 5]?.slice(1) ?? 'b6a0ff', 16);
      const travel = 1 - (1 - p) * (1 - p);
      spot(origin, 14, tint);
      for (const target of targets) {
        const dx = target.x - origin.x,
          dy = target.y - origin.y;
        const length = Math.hypot(dx, dy) || 1;
        const n = { x: -dy / length, y: dx / length };
        // A white trunk leaves the Prism...
        glow(origin, lightPath(origin, target, null, travel), WHITE, 2, 0.6);
        // ...and splits into a fanned spectrum that re-converges on the bar.
        SPECTRUM.forEach((color, i) => {
          const o = (i - 2.5) * 7;
          const end = { x: target.x + n.x * o * 0.4, y: target.y + n.y * o * 0.4 };
          const control = {
            x: origin.x + dx * 0.5 + n.x * o * 3,
            y: origin.y + dy * 0.5 + n.y * o * 3,
          };
          let previous = origin;
          for (let s = 1; s <= 6; s++) {
            const next = lightPath(origin, end, control, (travel * s) / 6);
            g.lineStyle(7, color, alpha * 0.18).lineBetween(previous.x, previous.y, next.x, next.y);
            g.lineStyle(2.5, color, alpha * 0.85).lineBetween(
              previous.x,
              previous.y,
              next.x,
              next.y,
            );
            previous = next;
          }
        });
        if (p >= 0.6) spot(target, 16, tint, Math.min(1, (p - 0.6) / 0.25));
      }
      break;
    }
  }
}
