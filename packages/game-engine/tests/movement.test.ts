/**
 * Gate 1 movement acceptance tests (spec 11 GM-01..GM-05; 02 R02, R08, R10; CONTRACT_V0 §4).
 * GM-03 is PARTIAL at Gate 1 (ADR-0010): legality and the X update only; the committed
 * turn is verified at Gate 2.
 */
import { canonicalJson, validateGameState, type GameState } from '@prismline/game-contracts';
import command from '@prismline/game-contracts/fixtures/command.r12-slide-b.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { enumerateLegalMoves, validateAdvanceRow, validateSubmitMove } from '../src/index';
import { applySlide, SlideError } from '../src/slide';
import { advance, deepFreeze, r12State, stateWith, submit, type BarSpec } from './helpers';

/** GM-01 board: a 3-bar at x=2, y=4, held up by a column of 1-bars at x=2 on a 4-bar floor. */
const GM01: BarSpec[] = [
  [0, 9, 4],
  [2, 8, 1],
  [2, 7, 1],
  [2, 6, 1],
  [2, 5, 1],
  [2, 4, 3],
];
/** Row 9: A(x0,len1) and B(x2,len1); x1 and x3..7 free. */
const TWO_BARS: BarSpec[] = [
  [0, 9, 1],
  [2, 9, 1],
];

const reason = (state: GameState, blockId: number, targetX: number) =>
  validateSubmitMove(state, submit(state, blockId, targetX))?.reason ?? null;

describe('fixtures used by these tests are valid READY states', () => {
  it.each([
    ['GM01', GM01],
    ['TWO_BARS', TWO_BARS],
  ] as const)('%s', (_, specs) => {
    expect(validateGameState(stateWith(specs))).toMatchObject({ ok: true });
  });
});

describe('GM-01: move beyond the right boundary is rejected (02 R02 0 ≤ newX ≤ W-length)', () => {
  it('bar x=2, len=3 at y=4, targetX=6 is OUT_OF_BOUNDS; state and PRNG unchanged', () => {
    const state = deepFreeze(stateWith(GM01));
    const before = canonicalJson(state);
    expect(validateSubmitMove(state, submit(state, 6, 6))).toEqual({
      reason: 'OUT_OF_BOUNDS',
      message: expect.any(String),
    });
    expect(canonicalJson(state)).toBe(before);
  });

  it('targetX 5 (= W - length) is the furthest legal position; negative targetX is out of bounds', () => {
    const state = stateWith(GM01);
    expect(reason(state, 6, 5)).toBeNull();
    expect(reason(state, 6, -1)).toBe('OUT_OF_BOUNDS');
  });
});

describe('GM-02: a slide may not pass through another bar (02 R02 swept path)', () => {
  it('A cannot jump over B to a free cell beyond it', () => {
    const state = stateWith(TWO_BARS);
    expect(reason(state, 1, 4)).toBe('PATH_BLOCKED');
    expect(reason(state, 1, 2)).toBe('PATH_BLOCKED');
  });

  it('the gap before the blocker is reachable', () => {
    expect(reason(stateWith(TWO_BARS), 1, 1)).toBeNull();
  });

  it('a multi-cell bar is blocked by any overlap of its swept span', () => {
    // row 9: 2-bar at x=0, 1-bar at x=5; moving the 2-bar to x=4 would sweep x=0..5
    const state = stateWith([
      [0, 9, 2],
      [5, 9, 1],
    ]);
    expect(reason(state, 1, 4)).toBe('PATH_BLOCKED');
    expect(reason(state, 1, 3)).toBeNull();
  });
});

describe('GM-03 (PARTIAL at Gate 1, ADR-0010): a valid 3-cell slide', () => {
  it('is accepted, and the board step changes only that bar, X exactly once', () => {
    const state = deepFreeze(stateWith(TWO_BARS));
    // B from x=2 to x=5: traversed cells 3..5 are empty
    expect(reason(state, 2, 5)).toBeNull();
    const after = applySlide(state.bars, 2, 5);
    expect(after).toEqual([
      { id: 1, x: 0, y: 9, length: 1, styleId: 0 },
      { id: 2, x: 5, y: 9, length: 1, styleId: 0 },
    ]);
    expect(after[0]).toBe(state.bars[0]);
    expect(state.bars[1]?.x).toBe(2);
  });

  it('the R12 command (B 2→4) is legal and moves B to x=4 (02 R12)', () => {
    const state = r12State();
    expect(validateSubmitMove(state, command.data as never)).toBeNull();
    const moved = applySlide(state.bars, 2, 4).find((b) => b.id === 2);
    expect(moved).toEqual({ id: 2, x: 4, y: 9, length: 2, styleId: 1 });
  });
});

describe('GM-04: targetX equal to the current X is a NO_OP', () => {
  it('returns NO_OP and leaves the whole state, including PRNG, unchanged', () => {
    const state = deepFreeze(stateWith(TWO_BARS));
    const before = canonicalJson(state);
    expect(reason(state, 2, 2)).toBe('NO_OP');
    expect(canonicalJson(state)).toBe(before);
  });
});

describe('GM-05: stale turn or wrong run is rejected without a commit', () => {
  it.each([
    ['older expectedTurn', { expectedTurn: 2 }, 'STALE_TURN'],
    ['newer expectedTurn', { expectedTurn: 4 }, 'STALE_TURN'],
    ['wrong runId', { runId: 'other-run' }, 'WRONG_RUN'],
  ] as const)('%s', (_, change, expected) => {
    const state = deepFreeze(stateWith(TWO_BARS, { turnNumber: 3 }));
    const before = canonicalJson(state);
    expect(validateSubmitMove(state, { ...submit(state, 2, 5), ...change })?.reason).toBe(expected);
    expect(validateAdvanceRow(state, { ...advance(state), ...change })?.reason).toBe(expected);
    expect(canonicalJson(state)).toBe(before);
  });
});

describe('rejection precedence (CONTRACT_V0 §4: first failing check wins)', () => {
  const base = () => stateWith(TWO_BARS);
  it.each([
    [
      'malformed beats everything',
      (s: GameState) => ({ ...submit(s, 9, 9), targetX: 1.5, runId: 'x' }),
      'MALFORMED_COMMAND',
    ],
    ['wrong command type', (s: GameState) => advance(s), 'MALFORMED_COMMAND'],
    [
      'wrong run beats stale turn',
      (s: GameState) => ({ ...submit(s, 9, 9), runId: 'x', expectedTurn: 5 }),
      'WRONG_RUN',
    ],
    [
      'stale beats unknown block',
      (s: GameState) => ({ ...submit(s, 9, 9), expectedTurn: 5 }),
      'STALE_TURN',
    ],
    ['unknown block beats bounds', (s: GameState) => submit(s, 9, 99), 'UNKNOWN_BLOCK'],
    ['no-op beats nothing else', (s: GameState) => submit(s, 1, 0), 'NO_OP'],
    ['out of bounds beats path', (s: GameState) => submit(s, 1, 8), 'OUT_OF_BOUNDS'],
  ] as const)('%s', (_, make, expected) => {
    const state = base();
    expect(validateSubmitMove(state, make(state) as never)?.reason).toBe(expected);
  });

  it('UNSUPPORTED_VERSION comes after MALFORMED and before WRONG_RUN', () => {
    const state = stateWith(TWO_BARS, { rulesVersion: '9.9' });
    expect(validateSubmitMove(state, { ...submit(state, 1, 1), runId: 'x' })?.reason).toBe(
      'UNSUPPORTED_VERSION',
    );
    for (const change of [{ balanceVersion: '9.9' }, { schemaVersion: 2 }]) {
      const s = { ...stateWith(TWO_BARS), ...change } as GameState;
      expect(validateSubmitMove(s, submit(s, 1, 1))?.reason).toBe('UNSUPPORTED_VERSION');
      expect(validateAdvanceRow(s, advance(s))?.reason).toBe('UNSUPPORTED_VERSION');
    }
  });

  it('GAME_OVER rejects every move and Advance Row', () => {
    const state = stateWith(TWO_BARS, {
      phase: 'GAME_OVER',
      nextRow: null,
      gameOverReason: 'TOP_ROW_OCCUPIED',
    });
    expect(reason(state, 1, 1)).toBe('GAME_OVER');
    expect(validateAdvanceRow(state, advance(state))?.reason).toBe('GAME_OVER');
    expect(enumerateLegalMoves(state)).toEqual([]);
  });

  it('every rejection carries a human-readable message', () => {
    const state = stateWith(TWO_BARS);
    for (const target of [0, 2, 4, 8]) {
      const r = validateSubmitMove(state, submit(state, 1, target));
      expect(r === null || r.message.length > 0).toBe(true);
    }
  });
});

describe('validateAdvanceRow (02 R08: only during a true no-move deadlock)', () => {
  it('rejects NOT_DEADLOCKED while any legal slide exists', () => {
    const state = r12State();
    expect(validateAdvanceRow(state, advance(state))?.reason).toBe('NOT_DEADLOCKED');
  });

  it('accepts on an empty READY board (the only deadlock, ADR-0009)', () => {
    const state = stateWith([]);
    expect(validateAdvanceRow(state, advance(state))).toBeNull();
  });

  it('rejects malformed or wrong-type commands', () => {
    const state = stateWith([]);
    expect(validateAdvanceRow(state, { type: 'AdvanceRow' } as never)?.reason).toBe(
      'MALFORMED_COMMAND',
    );
    expect(validateAdvanceRow(state, submit(state, 1, 1) as never)?.reason).toBe(
      'MALFORMED_COMMAND',
    );
  });
});

describe('enumerateLegalMoves', () => {
  it('lists every reachable target, sorted by blockId then targetX', () => {
    expect(enumerateLegalMoves(stateWith(TWO_BARS))).toEqual([
      { blockId: 1, targetX: 1 },
      { blockId: 2, targetX: 1 },
      { blockId: 2, targetX: 3 },
      { blockId: 2, targetX: 4 },
      { blockId: 2, targetX: 5 },
      { blockId: 2, targetX: 6 },
      { blockId: 2, targetX: 7 },
    ]);
  });

  it('filters by blockId, and returns [] for an id not on the board', () => {
    const state = stateWith(TWO_BARS);
    expect(enumerateLegalMoves(state, 1)).toEqual([{ blockId: 1, targetX: 1 }]);
    expect(enumerateLegalMoves(state, 42)).toEqual([]);
  });

  it('a bar that spans the whole free width of its row has no moves', () => {
    expect(
      enumerateLegalMoves(
        stateWith([
          [0, 9, 4],
          [4, 9, 3],
        ]),
        1,
      ),
    ).toEqual([]);
  });
});

describe('applySlide (internal Gate 1 board step)', () => {
  it('refuses an illegal slide instead of producing an invalid board', () => {
    const bars = stateWith(TWO_BARS).bars;
    expect(() => applySlide(bars, 1, 4)).toThrow(SlideError);
    expect(() => applySlide(bars, 9, 1)).toThrow(SlideError);
    expect(() => applySlide(bars, 1, 0)).toThrow(SlideError);
    expect(() => applySlide(bars, 1, -1)).toThrow(SlideError);
  });
});
