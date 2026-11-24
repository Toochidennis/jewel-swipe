import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, type SaveStore } from '../src/game/session';
import { PlayScene } from '../src/game/scene';
import type { GameShell } from '../src/game/shell';

vi.mock('../src/fx/effects', () => ({
  Effects: class {
    clear = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock('phaser', () => ({ Scene: vi.fn(), Scenes: { Events: { SHUTDOWN: 'shutdown' } } }));

describe('scene boot timing', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('cancels only the drag whose capture was lost and removes the listener on shutdown', () => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const surface = Object.assign(new EventTarget(), { hasPointerCapture: () => false });
    const remove = vi.spyOn(surface, 'removeEventListener');
    const store: SaveStore = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    const session = new GameSession(store, 1);
    const shell = { surface, update: vi.fn() } as unknown as GameShell;
    const scene = new PlayScene(session, shell);
    const graphic = { setDepth: vi.fn().mockReturnThis(), clear: vi.fn() };
    const once = vi.fn();
    Reflect.set(scene, 'add', {
      graphics: () => graphic,
      container: () => ({ add: vi.fn(), setMask: vi.fn() }),
    });
    Reflect.set(scene, 'make', {
      graphics: () => ({
        fillStyle: vi.fn().mockReturnThis(),
        fillRect: vi.fn().mockReturnThis(),
        createGeometryMask: vi.fn(),
      }),
    });
    Reflect.set(scene, 'game', { canvas: new EventTarget() });
    Reflect.set(scene, 'events', { once });
    Reflect.set(scene, 'resize', vi.fn());
    vi.spyOn(scene, 'reconcile').mockImplementation(() => {});
    Reflect.set(scene, 'playback', undefined);
    vi.spyOn(scene, 'interrupt').mockImplementation(() => {});
    scene.create();
    const sprite = {
      setPosition: vi.fn().mockReturnThis(),
      setDepth: vi.fn(),
      clearTint: vi.fn(),
      setDisplaySize: vi.fn(),
    };
    const drag = { pointerId: 7, bar: { x: 2, y: 9 }, sprite };
    Reflect.set(Reflect.get(scene, 'pointerInput') as object, 'drag', drag);
    const loseCapture = (pointerId: number) =>
      surface.dispatchEvent(Object.assign(new Event('lostpointercapture'), { pointerId }));
    loseCapture(8);
    expect(scene.hasSelection).toBe(true);
    expect(sprite.setPosition).not.toHaveBeenCalled();
    loseCapture(7);
    expect(scene.hasSelection).toBe(false);
    expect(sprite.setPosition).toHaveBeenCalledWith(160, 720);
    expect(sprite.setDepth).toHaveBeenCalledWith(0);
    expect(session.state.turnNumber).toBe(0);
    const shutdown = once.mock.calls[0]?.[1] as () => void;
    shutdown();
    expect(remove).toHaveBeenCalledWith('lostpointercapture', expect.any(Function));
    Reflect.set(Reflect.get(scene, 'pointerInput') as object, 'drag', drag);
    loseCapture(7);
    expect(scene.hasSelection).toBe(true);
  });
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
    Reflect.set(scene, 'playback', { stages: () => [] });
    Reflect.set(shell, 'preferences', { value: { animation: 'normal' } });
    vi.spyOn(scene, 'cancelSelection').mockImplementation(() => {});
    const deadlock = 'No blocks can slide. Advance the next row to continue.';
    vi.spyOn(scene, 'reconcile').mockImplementation(() => message(deadlock));
    await scene.play(result);
    expect(message).toHaveBeenLastCalledWith(deadlock);
    expect(session.isBusy).toBe(false);
  });
});
