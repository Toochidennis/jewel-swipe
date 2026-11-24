import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, type SaveStore } from '../src/game/session';
import { PlayScene } from '../src/game/scene';
import type { GameShell } from '../src/game/shell';

vi.mock('phaser', () => ({ Scene: vi.fn() }));

describe('scene boot timing', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('unlocks an accepted command even before create has run', async () => {
    const store: SaveStore = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    const session = new GameSession(store, 1);
    const shell = { message: vi.fn() } as unknown as GameShell;
    const scene = new PlayScene(session, shell);
    const result = session.submit(2, 4);
    expect(result.status).toBe('accepted');
    expect(session.isBusy).toBe(true);
    await scene.play(result);
    expect(session.isBusy).toBe(false);
  });

  it('keeps the deadlock announcement after a turn that also clears a row', async () => {
    vi.stubGlobal('document', { hidden: false });
    const store: SaveStore = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    const session = new GameSession(store, 1);
    const result = session.submit(2, 4);
    expect(result.events.some((event) => event.type === 'RowsCleared')).toBe(true);
    // Isolate the end-of-playback status priority from sprite/tween rendering.
    vi.spyOn(session, 'legalMoves').mockReturnValue([]);
    const message = vi.fn();
    const shell = { message, update: vi.fn() } as unknown as GameShell;
    const scene = new PlayScene(session, shell);
    Reflect.set(scene, 'ready', true);
    Reflect.set(scene, 'event', vi.fn().mockResolvedValue(undefined));
    vi.spyOn(scene, 'cancelSelection').mockImplementation(() => {});
    const deadlock = 'No blocks can slide. Advance the next row to continue.';
    vi.spyOn(scene, 'reconcile').mockImplementation(() => message(deadlock));
    await scene.play(result);
    expect(message).toHaveBeenLastCalledWith(deadlock);
    expect(session.isBusy).toBe(false);
  });
});
