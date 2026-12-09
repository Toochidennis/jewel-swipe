/**
 * Gate 2 properties over generated valid boards, moves and previews (02 R04–R11).
 */
import fc from 'fast-check';
import {
  BOARD_WIDTH,
  canonicalJson,
  validateGameState,
  validateTranscript,
  type GameState,
  type RowSegment,
} from '@prismline/game-contracts';
import { describe, expect, it } from 'vitest';
import { createEngine, enumerateLegalMoves, fixturePreviewSource } from '../src/index';
import { advance, deepFreeze, grammarRow, readyBoard, submit } from './helpers';

const cells = (bars: readonly { length: number }[]) => bars.reduce((n, b) => n + b.length, 0);

/** A READY board with a random locked preview, a random next preview and a random legal action. */
const turnCase = fc.tuple(readyBoard, grammarRow, grammarRow).chain(([board, locked, next]) => {
  const state: GameState = { ...board, nextRow: { previewId: 1, bars: locked } };
  const moves = enumerateLegalMoves(state);
  const action =
    moves.length === 0
      ? fc.constant(advance(state))
      : fc.constantFrom(...moves).map((m) => submit(state, m.blockId, m.targetX));
  return action.map((command) => ({ state, next, command }));
});

function run(
  state: GameState,
  next: readonly RowSegment[],
  command: ReturnType<typeof submit> | ReturnType<typeof advance>,
) {
  const engine = createEngine(fixturePreviewSource([next], state.nextPreviewId));
  return command.type === 'SubmitMove'
    ? engine.submitMove(state, command)
    : engine.advanceRow(state, command);
}

describe('every accepted turn (properties)', () => {
  it('yields a valid state and a valid transcript with exactly one inserted row', () => {
    fc.assert(
      fc.property(turnCase, ({ state, next, command }) => {
        const result = run(deepFreeze(state), next, command);
        expect(result.status).toBe('accepted');
        expect(validateGameState(result.state)).toMatchObject({ ok: true });
        expect(validateTranscript(result.events)).toMatchObject({ ok: true });
        expect(result.events.filter((e) => e.type === 'RowInserted')).toHaveLength(1);
        expect(result.state.turnNumber).toBe(state.turnNumber + 1);
      }),
    );
  });

  it('conserves cells: after = before + inserted − 8 × cleared rows', () => {
    fc.assert(
      fc.property(turnCase, ({ state, next, command }) => {
        const result = run(state, next, command);
        const cleared = result.events.reduce(
          (n, e) => (e.type === 'RowsCleared' ? n + e.payload.rowIndices.length : n),
          0,
        );
        expect(cells(result.state.bars)).toBe(
          cells(state.bars) + cells(state.nextRow?.bars ?? []) - BOARD_WIDTH * cleared,
        );
      }),
    );
  });

  it('keeps ids stable: surviving bars keep their id, length and style; new ids are never reused', () => {
    fc.assert(
      fc.property(turnCase, ({ state, next, command }) => {
        const result = run(state, next, command);
        const old = new Map(state.bars.map((b) => [b.id, b]));
        for (const b of result.state.bars) {
          const was = old.get(b.id);
          if (was === undefined) expect(b.id).toBeGreaterThanOrEqual(state.nextBarId);
          else expect([b.length, b.styleId]).toEqual([was.length, was.styleId]);
        }
        expect(result.state.nextBarId).toBe(state.nextBarId + (state.nextRow?.bars.length ?? 0));
      }),
    );
  });

  it('ends the run exactly when the final top row is occupied (02 R08)', () => {
    fc.assert(
      fc.property(turnCase, ({ state, next, command }) => {
        const result = run(state, next, command);
        const top = result.state.bars.some((b) => b.y === 0);
        expect(result.state.phase).toBe(top ? 'GAME_OVER' : 'READY');
        expect(result.state.nextRow).toEqual(
          top ? null : { previewId: state.nextPreviewId, bars: next },
        );
      }),
    );
  });

  it('is deterministic and never mutates its input (02 R10)', () => {
    fc.assert(
      fc.property(turnCase, ({ state, next, command }) => {
        const frozen = deepFreeze(state);
        const before = canonicalJson(frozen);
        const a = run(frozen, next, command);
        const b = run(frozen, next, command);
        expect(canonicalJson(b)).toBe(canonicalJson(a));
        expect(canonicalJson(frozen)).toBe(before);
      }),
    );
  });
});

describe('multi-turn replay (02 R10, 11 RNG-03 at the physics level)', () => {
  const game = fc.record({
    board: readyBoard,
    rows: fc.array(grammarRow, { minLength: 6, maxLength: 6 }),
    picks: fc.array(fc.nat(), { minLength: 5, maxLength: 5 }),
  });

  it('replaying the same commands with the same previews reproduces every result byte for byte', () => {
    fc.assert(
      fc.property(game, ({ board, rows, picks }) => {
        const start: GameState = { ...board, nextRow: { previewId: 1, bars: rows[0] ?? [] } };
        const play = () => {
          const engine = createEngine(fixturePreviewSource(rows.slice(1), 2));
          const log: string[] = [];
          let state = start;
          for (const pick of picks) {
            if (state.phase === 'GAME_OVER') break;
            const moves = enumerateLegalMoves(state);
            const move = moves[pick % Math.max(moves.length, 1)];
            const result =
              move === undefined
                ? engine.advanceRow(state, advance(state))
                : engine.submitMove(state, submit(state, move.blockId, move.targetX));
            expect(result.status).toBe('accepted');
            expect(validateGameState(result.state)).toMatchObject({ ok: true });
            log.push(canonicalJson(result));
            state = result.state;
          }
          return log;
        };
        expect(play()).toEqual(play());
      }),
      { numRuns: 50 },
    );
  });
});
