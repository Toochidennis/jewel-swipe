import { describe, expect, it } from 'vitest';
import { BarSelection } from '../src/game/selection';
import { GameSession, type SaveStore } from '../src/game/session';
const storage: SaveStore = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
describe('BarSelection', () => {
  it('steps only through engine targets, clamps, and cancels without a command', () => {
    const session = new GameSession(storage, 1);
    const selection = new BarSelection(session);
    expect(selection.select(2)).toBe(true);
    expect(selection.x).toBe(2);
    selection.step(1);
    expect(selection.x).toBe(3);
    selection.step(1);
    selection.step(1);
    expect(selection.x).toBe(4);
    selection.step(-1);
    expect(selection.x).toBe(3);
    selection.cancel();
    expect(selection.commit()).toBeUndefined();
    expect(session.state.turnNumber).toBe(0);
  });
  it('consumes a selection once and ignores busy and stale selections', () => {
    const session = new GameSession(storage, 1);
    const selection = new BarSelection(session);
    selection.select(2);
    selection.step(1);
    expect(selection.commit()?.status).toBe('accepted');
    expect(selection.commit()).toBeUndefined();
    expect(selection.select(2)).toBe(false);
    session.finishPlayback();
    const move = session.legalMoves()[0];
    if (!move) throw new Error('Expected a legal move');
    selection.select(move.blockId);
    session.newRun(2);
    expect(selection.commit()).toBeUndefined();
    expect(session.state.turnNumber).toBe(0);
  });
  it('does not submit the start column or an unknown bar', () => {
    const session = new GameSession(storage, 1);
    const selection = new BarSelection(session);
    expect(selection.select(999)).toBe(false);
    selection.select(2);
    expect(selection.commit()).toBeUndefined();
    expect(session.state.turnNumber).toBe(0);
  });
});
