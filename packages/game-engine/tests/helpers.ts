import type { Bar, BarLength, GameState } from '@prismline/game-contracts';
import r12 from '@prismline/game-contracts/fixtures/state.r12-ready.json' with { type: 'json' };

/** [x, y, length] of a bar; ids are assigned 1..n in order. */
export type BarSpec = readonly [x: number, y: number, length: BarLength];

/** A READY state (from the R12 fixture) with the given bars. Callers keep it valid. */
export function stateWith(
  specs: readonly BarSpec[],
  overrides: Partial<GameState> = {},
): GameState {
  const base = JSON.parse(JSON.stringify(r12.data)) as GameState;
  const bars: Bar[] = specs.map(([x, y, length], i) => ({ id: i + 1, x, y, length, styleId: 0 }));
  return { ...base, bars, nextBarId: bars.length + 1, ...overrides };
}

export const r12State = (): GameState => JSON.parse(JSON.stringify(r12.data)) as GameState;

/** Recursively freezes a value so any mutation throws in strict mode. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

export const submit = (state: GameState, blockId: number, targetX: number) =>
  ({
    type: 'SubmitMove',
    runId: state.runId,
    expectedTurn: state.turnNumber,
    blockId,
    targetX,
  }) as const;

export const advance = (state: GameState) =>
  ({ type: 'AdvanceRow', runId: state.runId, expectedTurn: state.turnNumber }) as const;
