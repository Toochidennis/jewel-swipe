import fc from 'fast-check';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  validateRowDefinition,
  type Bar,
  type BarLength,
  type GameState,
  type RowSegment,
} from '@prismline/game-contracts';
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

/**
 * A valid READY board: rows are filled bottom-up from random tilings; a bar above the
 * floor is kept only if some cell directly below it is occupied (02 R04 support). Rows
 * are never full (at least one empty cell) and the top row is always empty.
 */
export const readyBoard: fc.Arbitrary<GameState> = fc
  .array(fc.array(fc.integer({ min: 0, max: 4 }), { maxLength: 8 }), {
    minLength: BOARD_HEIGHT - 1,
    maxLength: BOARD_HEIGHT - 1,
  })
  .map((rows) => {
    const specs: BarSpec[] = [];
    let below = new Array<boolean>(BOARD_WIDTH).fill(true); // the floor
    rows.forEach((parts, i) => {
      const y = BOARD_HEIGHT - 1 - i; // y = 9 .. 1
      const cells = new Array<boolean>(BOARD_WIDTH).fill(false);
      let x = 0;
      for (const p of parts) {
        const length = Math.max(p, 1);
        if (x + length > BOARD_WIDTH) break;
        const supported = below.slice(x, x + length).some(Boolean);
        const wouldFill = cells.filter(Boolean).length + length === BOARD_WIDTH;
        if (p > 0 && supported && !wouldFill) {
          specs.push([x, y, p as BarLength]);
          cells.fill(true, x, x + length);
        }
        x += length;
      }
      below = cells;
    });
    return stateWith(specs);
  });

/** A grammar-valid incoming row (02 R06, 03 C): 1-3 empty cells, at least one bar of length 1-2. */
export const grammarRow: fc.Arbitrary<readonly RowSegment[]> = fc
  .array(fc.integer({ min: 0, max: 4 }), { maxLength: 8 })
  .map((parts) => {
    const bars: RowSegment[] = [];
    let x = 0;
    for (const p of parts) {
      const length = Math.max(p, 1);
      if (x + length > BOARD_WIDTH) break;
      if (p > 0) bars.push({ x, length: p as BarLength, styleId: x % 5 });
      x += length;
    }
    return bars;
  })
  .filter((bars) => validateRowDefinition({ previewId: 1, bars }).ok);
