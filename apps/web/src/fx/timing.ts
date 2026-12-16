import type { GameEvent } from '@prismline/game-contracts';
export type AnimationProfile = 'normal' | 'turbo' | 'reduced';
const normal = {
  select: 80,
  slide: 75,
  fallMin: 70,
  fallMax: 630,
  charge: 120,
  sweep: 120,
  clear: 24,
  rise: 130,
  score: 600,
  reward: 900,
  combo: 350,
  level: 1500,
  over: 1200,
  shake: 110,
  particleLife: 300,
  cap: 4000,
  demoteAfter: 2000,
} as const;
export type Timing = { readonly [K in keyof typeof normal]: number };
export const TIMING: Readonly<Record<AnimationProfile, Timing>> = {
  normal,
  turbo: Object.fromEntries(
    // Tween startup/completion still costs browser frames at either speed.
    Object.entries(normal).map(([key, value]) => [key, value * 0.42]),
  ) as Timing,
  reduced: {
    ...normal,
    select: 0,
    slide: 35,
    fallMin: 40,
    fallMax: 65,
    charge: 200,
    sweep: 0,
    clear: 240,
    rise: 50,
    score: 0,
    reward: 100,
    combo: 120,
    level: 0,
    over: 0,
    shake: 0,
    particleLife: 0,
  },
};

/** Special targeting light runs longer than other lights so the motion can be read (B10). */
export const SPECIAL_LIGHT_SCALE = 2.6;

/** Conservative transcript budget, grouping adjacent synchronous fall ticks. */
export function playbackBudget(events: readonly GameEvent[], t: Timing): number {
  return events.reduce((sum, event, index) => {
    switch (event.type) {
      case 'MoveCommitted':
        return sum + t.slide;
      case 'BarsFell':
        return sum + (events[index - 1]?.type === 'BarsFell' ? 0 : t.fallMax);
      case 'RowsCleared':
        return sum + t.charge + t.sweep + t.clear;
      case 'BoardShiftedUp':
        return sum + t.rise;
      case 'GameEnded':
        return sum + t.over;
      case 'SpecialTargeted':
        return sum + t.slide * 3 * SPECIAL_LIGHT_SCALE;
      case 'BonusAwarded':
      case 'GuardianCharged':
      case 'GuardianSpent':
        return sum + t.slide * 3 + (event.type === 'GuardianSpent' ? t.clear + 30 : 0);
      case 'RunRevived':
        return sum + t.slide * 3 + t.clear + 30;
      case 'BarsRemovedByEffect':
        return sum + t.slide * 0.9 + t.clear + 30;
      case 'BarsPulled':
        return sum + event.payload.moves.length * t.slide * 2;
      case 'BountiesAged':
        return sum + t.slide;
      case 'SpecialFizzled':
        return sum + t.slide * 3;
      default:
        return sum;
    }
  }, 0);
}
