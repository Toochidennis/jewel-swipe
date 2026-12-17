/**
 * Gate 1 property tests (07 Gate 1 "property tests with generated valid boards").
 * Boards come from an independent generator and are checked with validateGameState,
 * so every property runs on canonical READY states (02 R01, R11).
 */
import fc from 'fast-check';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  canonicalJson,
  validateGameState,
  type GameState,
  type LegalMove,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { enumerateLegalMoves, validateAdvanceRow, validateSubmitMove } from '../src/index';
import { applySlide } from '../src/slide';
import { advance, deepFreeze, readyBoard, submit } from './helpers';

/** Targets around and beyond the board, to probe bounds. */
const target = fc.integer({ min: -3, max: BOARD_WIDTH + 3 });

describe('generated boards are canonical READY states', () => {
  it('validateGameState accepts every generated board', () => {
    fc.assert(
      fc.property(readyBoard, (state) => {
        expect(validateGameState(state)).toMatchObject({ ok: true });
      }),
    );
  });
});

describe('enumeration and validation agree (07 Gate 1)', () => {
  it('a (bar, targetX) pair is enumerated exactly when validateSubmitMove accepts it', () => {
    fc.assert(
      fc.property(readyBoard, target, (state, targetX) => {
        const legal = new Set(enumerateLegalMoves(state).map((m) => `${m.blockId}:${m.targetX}`));
        for (const bar of state.bars) {
          const accepted = validateSubmitMove(state, submit(state, bar.id, targetX)) === null;
          expect(accepted).toBe(legal.has(`${bar.id}:${targetX}`));
        }
      }),
    );
  });

  it('every enumerated move is accepted, and the per-bar filter matches the full list', () => {
    fc.assert(
      fc.property(readyBoard, (state) => {
        const all = enumerateLegalMoves(state);
        for (const move of all) {
          expect(validateSubmitMove(state, submit(state, move.blockId, move.targetX))).toBeNull();
        }
        const perBar = state.bars.flatMap((b) => enumerateLegalMoves(state, b.id));
        expect(perBar).toEqual(all);
      }),
    );
  });

  it('validateAdvanceRow accepts exactly when there is no legal slide', () => {
    fc.assert(
      fc.property(readyBoard, (state) => {
        const deadlocked = enumerateLegalMoves(state).length === 0;
        expect(validateAdvanceRow(state, advance(state)) === null).toBe(deadlocked);
      }),
    );
  });
});

describe('legal slides (02 R02, R03)', () => {
  const withMove: fc.Arbitrary<{ state: GameState; move: LegalMove | null }> = readyBoard.chain(
    (state): fc.Arbitrary<{ state: GameState; move: LegalMove | null }> => {
      const moves = enumerateLegalMoves(state);
      return moves.length === 0
        ? fc.constant({ state, move: null })
        : fc.constantFrom(...moves).map((move) => ({ state, move }));
    },
  );

  it('change only the moved bar, only its X, keep the board overlap-free and conserve row occupancy', () => {
    fc.assert(
      fc.property(withMove, ({ state, move }) => {
        if (move === null) return;
        const frozen = deepFreeze(state);
        const after = applySlide(frozen.bars, move.blockId, move.targetX);
        expect(after.map((b) => b.id)).toEqual(frozen.bars.map((b) => b.id));
        after.forEach((b, i) => {
          const was = frozen.bars[i];
          if (b.id === move.blockId) expect(b).toEqual({ ...was, x: move.targetX });
          else expect(b).toBe(was);
        });
        const occupied = new Set<string>();
        for (const b of after) {
          for (let c = b.x; c < b.x + b.length; c++) {
            expect(c).toBeLessThan(BOARD_WIDTH);
            expect(occupied.has(`${c},${b.y}`)).toBe(false);
            occupied.add(`${c},${b.y}`);
          }
        }
        // CR-001 / R03: a horizontal slide keeps each row's occupied-cell count
        const count = (bars: readonly { y: number; length: number }[], y: number) =>
          bars.filter((b) => b.y === y).reduce((n, b) => n + b.length, 0);
        for (let y = 0; y < BOARD_HEIGHT; y++) expect(count(after, y)).toBe(count(frozen.bars, y));
      }),
    );
  });
});

describe('validation never mutates and is deterministic (02 R02, R10)', () => {
  it('any command (well-formed or not) leaves a frozen state byte-identical', () => {
    const anyCommand = fc.oneof(
      fc.record({
        type: fc.constant('SubmitMove'),
        runId: fc.constantFrom('fixture-r12', 'other'),
        expectedTurn: fc.integer({ min: -1, max: 2 }),
        blockId: fc.integer({ min: -1, max: 40 }),
        targetX: target,
      }),
      fc.record({
        type: fc.constant('AdvanceRow'),
        runId: fc.constantFrom('fixture-r12', 'other'),
        expectedTurn: fc.integer({ min: -1, max: 2 }),
      }),
      fc.anything(),
    );
    fc.assert(
      fc.property(readyBoard, anyCommand, (state, command) => {
        const frozen = deepFreeze(state);
        const before = canonicalJson(frozen);
        const first = [
          validateSubmitMove(frozen, command as never),
          validateAdvanceRow(frozen, command as never),
          enumerateLegalMoves(frozen),
        ];
        const second = [
          validateSubmitMove(frozen, command as never),
          validateAdvanceRow(frozen, command as never),
          enumerateLegalMoves(frozen),
        ];
        expect(second).toEqual(first);
        expect(canonicalJson(frozen)).toBe(before);
      }),
    );
  });
});
