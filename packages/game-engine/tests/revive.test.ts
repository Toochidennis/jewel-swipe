/** CR-005 §2: the rewarded second chance. */
import {
  validateGameState,
  validateReviveTranscript,
  type GameState,
  type ReviveCommand,
} from '@prismline/game-contracts';
import gameOver from '@prismline/game-contracts/fixtures/state.game-over-sample.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { createEngine, revive, validateRevive } from '../src/index';
import { settle } from '../src/physics';
import { Transcript } from '../src/transcript';
import { advance, deepFreeze, r12State, submit } from './helpers';

const engine = createEngine();
const over = (patch: Partial<GameState> = {}): GameState => ({
  ...(JSON.parse(JSON.stringify(gameOver.data)) as GameState),
  ...patch,
});
const cmd = (s: GameState, patch: Partial<ReviveCommand> = {}): ReviveCommand => ({
  type: 'Revive',
  runId: s.runId,
  expectedTurn: s.turnNumber,
  ...patch,
});

describe('validateRevive', () => {
  it('follows the precedence: malformed, version, run, turn, not over, already revived', () => {
    const s = over();
    const reason = (state: GameState, command: unknown) =>
      validateRevive(state, command as ReviveCommand)?.reason ?? null;
    expect(reason(s, cmd(s))).toBeNull();
    expect(reason(s, { type: 'Revive' })).toBe('MALFORMED_COMMAND');
    expect(reason(s, advance(s))).toBe('MALFORMED_COMMAND');
    expect(reason({ ...s, rulesVersion: '2.1' }, cmd(s))).toBe('UNSUPPORTED_VERSION');
    expect(reason(s, cmd(s, { runId: 'other' }))).toBe('WRONG_RUN');
    expect(reason(s, cmd(s, { expectedTurn: 3 }))).toBe('STALE_TURN');
    expect(reason(r12State(), cmd(r12State()))).toBe('NOT_GAME_OVER');
    expect(reason(over({ revived: true }), cmd(s))).toBe('ALREADY_REVIVED');
  });
  it('still rejects turn commands on a GAME_OVER state', () => {
    expect(engine.validateAdvanceRow(over(), advance(over()))?.reason).toBe('GAME_OVER');
  });
});

describe('revive', () => {
  it('clears rows 0-2, locks the next preview and marks the run revived', () => {
    const s = deepFreeze(over());
    const result = engine.revive(s, cmd(s));
    expect(result.status).toBe('accepted');
    const next = result.state;
    expect(validateGameState(next).ok).toBe(true);
    expect(next.bars.map((b) => b.id)).toEqual([40, 41, 42, 43, 44, 45, 46]);
    expect(next.bars.every((b) => b.y >= 3)).toBe(true);
    expect(next).toMatchObject({
      phase: 'READY',
      gameOverReason: null,
      turnNumber: 32,
      revived: true,
      score: 192,
      rowsClearedTotal: 12,
      level: 2,
      nextBarId: 50,
      nextPreviewId: 34,
      guardianCharges: 0,
    });
    expect(next.nextRow?.previewId).toBe(33);
    expect(next.prngState).not.toEqual(s.prngState);
    const types = result.events.map((e) => e.type);
    expect(types).toEqual(['TurnStarted', 'RunRevived', 'PreviewLocked']);
    expect(result.events[1]?.payload).toEqual({ rows: [0, 1, 2], removedBarIds: [47, 48, 49] });
    expect(validateReviveTranscript(result.events).ok).toBe(true);
  });
  it('is deterministic and leaves remaining bars settled', () => {
    const a = engine.revive(over(), cmd(over()));
    const b = engine.revive(over(), cmd(over()));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const t = new Transcript(0);
    settle(a.state.bars, t);
    expect(t.events).toEqual([]);
  });
  it('fizzles removed specials with REVIVE, in id order', () => {
    const base = over();
    const bars = base.bars.map((b) =>
      b.id === 48
        ? { ...b, special: 'beam' as const }
        : b.id === 49
          ? { ...b, special: 'spark' as const }
          : b,
    );
    const s = { ...base, bars };
    const result = engine.revive(s, cmd(s));
    expect(result.events.filter((e) => e.type === 'SpecialFizzled').map((e) => e.payload)).toEqual([
      { blockId: 48, kind: 'beam', reason: 'REVIVE', depth: null, waveIndex: null },
      { blockId: 49, kind: 'spark', reason: 'REVIVE', depth: null, waveIndex: null },
    ]);
    expect(validateReviveTranscript(result.events).ok).toBe(true);
  });
  it('reports a deadlock when no bar can slide afterwards', () => {
    // Any gap next to a bar is a legal slide, so only an empty board is deadlocked. A real
    // GAME_OVER board always keeps its supporting bars; this hand-made state reaches the branch.
    const base = over();
    const bars = [{ id: 49, x: 0, y: 0, length: 1 as const, styleId: 4 }];
    const empty = { ...base, bars };
    const source = () => ({
      bars: [
        { x: 0, length: 4 as const, styleId: 0 },
        { x: 4, length: 2 as const, styleId: 1 },
      ],
      prngState: base.prngState,
    });
    const result = revive(empty, cmd(empty), source);
    expect(result.state.bars).toEqual([]);
    expect(result.events.map((e) => e.type)).toEqual([
      'TurnStarted',
      'RunRevived',
      'PreviewLocked',
      'DeadlockDetected',
    ]);
  });
  it('returns the identical state and no events on a rejection', () => {
    const s = over({ revived: true });
    const result = engine.revive(s, cmd(s));
    expect(result).toMatchObject({ status: 'invalid', events: [] });
    expect(result.state).toBe(s);
  });
  it('allows one second chance per run: a later loss cannot be revived', () => {
    let state = engine.revive(over(), cmd(over())).state;
    for (let guard = 0; state.phase === 'READY' && guard < 200; guard++) {
      const moves = engine.enumerateLegalMoves(state);
      const move = moves[0];
      state = (
        move
          ? engine.submitMove(state, submit(state, move.blockId, move.targetX))
          : engine.advanceRow(state, advance(state))
      ).state;
    }
    expect(state.phase).toBe('GAME_OVER');
    expect(state.revived).toBe(true);
    expect(engine.validateRevive(state, cmd(state))?.reason).toBe('ALREADY_REVIVED');
  });
});
