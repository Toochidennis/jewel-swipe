import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SPECIAL_KINDS,
  UNLOCK_ROWS,
  type GameState,
  type RowDefinition,
} from '@prismline/game-contracts';
import { GameShell } from '../src/game/shell';
import { SPECIAL_ART } from '../src/art/specials';

describe('special discovery notices', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('announces each unlocked kind once and queues each first encounter once', () => {
    const nodes = new Map<
      string,
      {
        textContent: string;
        hidden: boolean;
        animate: ReturnType<typeof vi.fn>;
        getAnimations: () => [];
      }
    >();
    const node = (selector: string) => {
      if (!nodes.has(selector))
        nodes.set(selector, {
          textContent: '',
          hidden: true,
          animate: vi.fn(),
          getAnimations: () => [],
        });
      const result = nodes.get(selector);
      if (!result) throw Error(`Missing test node: ${selector}`);
      return result;
    };
    vi.stubGlobal('document', { querySelector: node });
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    const shell = Object.create(GameShell.prototype) as GameShell;
    Reflect.set(shell, 'unlocked', new Set());
    Reflect.set(shell, 'encountered', new Set());
    const queue: string[] = [];
    Reflect.set(shell, 'encounterQueue', queue);
    const discover = (rows: number) =>
      Reflect.apply(Reflect.get(shell, 'discover') as (state: GameState) => void, shell, [
        { unlockBaseRows: 0, rowsClearedTotal: rows },
      ]);
    for (const [index, kind] of SPECIAL_KINDS.entries()) {
      discover(UNLOCK_ROWS[kind]);
      const title = `${kind[0]?.toUpperCase()}${kind.slice(1)}`;
      expect(node('#unlock-notice').textContent).toBe(`New type unlocked · ${title}`);
      expect(node('#unlock-notice').animate).toHaveBeenCalledTimes(index + 1);
      discover(UNLOCK_ROWS[kind]);
      expect(node('#unlock-notice').animate).toHaveBeenCalledTimes(index + 1);
      const row = { bars: [{ special: kind }, { special: kind }] } as RowDefinition;
      shell.encounter(row);
      shell.encounter(row);
      expect(queue).toEqual([kind]);
      expect(node('#encounter-card').hidden).toBe(false);
      expect(node('#encounter-name').textContent).toBe(`Meet ${title}`);
      expect(node('#encounter-description').textContent).toBe(SPECIAL_ART[kind].description);
      queue.shift();
      Reflect.apply(Reflect.get(shell, 'showEncounter') as () => void, shell, []);
      shell.encounter(row);
      expect(queue).toEqual([]);
      expect(node('#encounter-card').hidden).toBe(true);
    }
    const saved = JSON.parse(setItem.mock.lastCall?.[1] as string) as unknown;
    expect(saved).toEqual({ unlocked: [...SPECIAL_KINDS], encountered: [...SPECIAL_KINDS] });
  });
});
