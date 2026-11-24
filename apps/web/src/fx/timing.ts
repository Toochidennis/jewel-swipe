import type { GameEvent } from '@prismline/game-contracts';
export type AnimationProfile = 'normal' | 'turbo' | 'reduced';
const normal = {
  select: 80,
  slide: 130,
  fallMin: 120,
  fallMax: 280,
  fallCell: 35,
  squash: 80,
  charge: 90,
  sweep: 120,
  hold: 45,
  clear: 170,
  stagger: 18,
  rise: 200,
  insertStagger: 12,
  score: 300,
  reward: 600,
  combo: 350,
  level: 400,
  over: 400,
  shake: 110,
  particleLife: 420,
  cap: 4000,
  glintInterval: 4800,
  glint: 480,
  demoteAfter: 2000,
} as const;
export type Timing = { readonly [K in keyof typeof normal]: number };
export const TIMING: Readonly<Record<AnimationProfile, Timing>> = {
  normal,
  turbo: Object.fromEntries(
    Object.entries(normal).map(([key, value]) => [key, value / 1.6]),
  ) as Timing,
  reduced: {
    ...normal,
    select: 0,
    slide: 35,
    fallMin: 40,
    fallMax: 65,
    fallCell: 5,
    squash: 0,
    charge: 0,
    sweep: 0,
    hold: 0,
    clear: 65,
    stagger: 0,
    rise: 50,
    insertStagger: 0,
    score: 0,
    reward: 100,
    combo: 120,
    level: 0,
    over: 0,
    shake: 0,
    particleLife: 0,
    glint: 0,
  },
};

/** Conservative transcript budget, grouping adjacent synchronous fall ticks. */
export function playbackBudget(events: readonly GameEvent[], t: Timing): number {
  return events.reduce((sum, event, index) => {
    switch (event.type) {
      case 'MoveCommitted':
        return sum + t.slide;
      case 'BarsFell':
        return sum + (events[index - 1]?.type === 'BarsFell' ? 0 : t.fallMax + t.squash);
      case 'RowsCleared':
        return sum + 2 * t.charge + t.sweep + t.hold + 7 * t.stagger + t.clear;
      case 'BoardShiftedUp':
        return sum + t.rise;
      case 'GameEnded':
        return sum + t.over;
      default:
        return sum;
    }
  }, 0);
}
