import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, type SaveStore } from '../src/game/session';
import { PlayScene } from '../src/game/scene';
import type { GameShell } from '../src/game/shell';
import { bakeTextures } from '../src/art/textures';

vi.mock('../src/art/textures', async (original) => ({
  ...(await original<typeof import('../src/art/textures')>()),
  bakeTextures: vi.fn(),
}));

vi.mock('../src/fx/special-bursts', () => ({
  SpecialBursts: class {
    nova = vi.fn();
    beam = vi.fn();
    comet = vi.fn();
    drill = vi.fn();
    prism = vi.fn();
    bonus = vi.fn();
    magnet = vi.fn();
    guardian = vi.fn();
    boardWave = vi.fn();
    freeze = vi.fn();
    clear = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock('../src/fx/effects', () => ({
  Effects: class {
    clear = vi.fn();
    destroy = vi.fn();
  },
}));
vi.mock('phaser', () => ({ Scene: vi.fn(), Scenes: { Events: { SHUTDOWN: 'shutdown' } } }));

describe('scene boot timing', () => {
  it('announces the sum of ScoreChanged deltas including special bonuses', async () => {
    vi.stubGlobal('document', { hidden: false });
    const session = new GameSession(
      { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
      1,
    );
    const result = session.submit(2, 4);
    if (result.status !== 'accepted') throw Error('Expected teaching turn');
    const events = [
      ...result.events,
      {
        type: 'BonusAwarded',
        payload: { source: 'spark', blockId: 1, waveIndex: 1, basis: 1, points: 16 },
      },
      { type: 'ScoreChanged', payload: { from: 8, to: 24, delta: 16 } },
    ] as typeof result.events;
    const shell = {
      message: vi.fn(),
      update: vi.fn(),
      preferences: { value: { animation: 'normal' } },
    } as unknown as GameShell;
    const scene = new PlayScene(session, shell);
    Reflect.set(scene, 'ready', true);
    Reflect.set(scene, 'playback', { stages: () => [] });
    vi.spyOn(scene, 'cancelSelection').mockImplementation(() => {});
    vi.spyOn(scene, 'reconcile').mockImplementation(() => {});
    await scene.play({ ...result, events });
    const total = events.reduce(
      (sum, e) => sum + (e.type === 'ScoreChanged' ? e.payload.delta : 0),
      0,
    );
    expect(shell.message).toHaveBeenLastCalledWith(`Cleared 1 row, +${total}`);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('ignores unchanged resize notifications and debounces size and DPR rebakes', () => {
    vi.useFakeTimers();
    const rect = { width: 320, height: 448 };
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const session = new GameSession(
      { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
      1,
    );
    const scene = new PlayScene(session, {
      surface: { getBoundingClientRect: () => rect },
    } as unknown as GameShell);
    Reflect.set(scene, 'ready', true);
    Reflect.set(scene, 'boardWidth', 320);
    Reflect.set(scene, 'boardHeight', 448);
    Reflect.set(scene, 'textureDpr', 2);
    const camera = {
      setViewport: vi.fn().mockReturnThis(),
      setZoom: vi.fn().mockReturnThis(),
      setScroll: vi.fn().mockReturnThis(),
      setOrigin: vi.fn(),
    };
    Reflect.set(scene, 'scale', { resize: vi.fn() });
    Reflect.set(scene, 'cameras', { main: camera });
    vi.spyOn(scene, 'reconcile').mockImplementation(() => {});
    const interrupt = vi.spyOn(scene, 'interrupt').mockImplementation(() => {
      session.finishPlayback();
    });
    const resize = Reflect.get(scene, 'onResize') as () => void;
    session.submit(2, 4);
    vi.mocked(bakeTextures).mockClear();
    resize();
    vi.advanceTimersByTime(150);
    expect(interrupt).not.toHaveBeenCalled();
    expect(bakeTextures).not.toHaveBeenCalled();
    expect(session.isBusy).toBe(true);
    rect.width = 300;
    resize();
    vi.advanceTimersByTime(100);
    rect.width = 280;
    resize();
    vi.advanceTimersByTime(149);
    expect(bakeTextures).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(interrupt).toHaveBeenCalledOnce();
    expect(bakeTextures).toHaveBeenCalledOnce();
    expect(bakeTextures).toHaveBeenLastCalledWith(scene, 560 / 640);
    window.devicePixelRatio = 3;
    resize();
    vi.advanceTimersByTime(150);
    expect(bakeTextures).toHaveBeenCalledTimes(2);
    expect(bakeTextures).toHaveBeenLastCalledWith(scene, 840 / 640);
  });
  it('cancels only the drag whose capture was lost and removes the listener on shutdown', () => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const surface = Object.assign(new EventTarget(), {
      hasPointerCapture: () => false,
      dataset: {},
    });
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
    Reflect.set(scene, 'game', { canvas: new EventTarget() });
    Reflect.set(scene, 'events', { once });
    Reflect.set(scene, 'resize', vi.fn());
    vi.spyOn(scene, 'reconcile').mockImplementation(() => {});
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

  it('reconciles and unlocks when preparation throws before the sequencer starts', async () => {
    vi.stubGlobal('document', { hidden: false });
    const session = new GameSession(
      { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
      1,
    );
    const scene = new PlayScene(session, { update: vi.fn() } as unknown as GameShell);
    Reflect.set(scene, 'ready', true);
    vi.spyOn(scene, 'cancelSelection').mockImplementation(() => {
      throw Error('prepare');
    });
    const reconcile = vi.spyOn(scene, 'reconcile').mockImplementation(() => {});
    await expect(scene.play(session.submit(2, 4))).rejects.toThrow('prepare');
    expect(session.isBusy).toBe(false);
    expect(reconcile).toHaveBeenCalledOnce();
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
