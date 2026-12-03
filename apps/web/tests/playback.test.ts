import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Phaser from 'phaser';
import type { GameEvent } from '@prismline/game-contracts';
import { Playback } from '../src/play/playback';
import { TIMING } from '../src/fx/timing';
import { GameShell } from '../src/game/shell';
import { PlayerProfile, PROFILE_KEY } from '../src/game/profile';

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
    land = vi.fn();
    burst = vi.fn();
  },
}));
vi.mock('../src/game/jewels', () => ({
  CELL: 80,
  jewel: (_scene: unknown, bar: { id: number }) => ({
    id: bar.id,
    y: 0,
    frame: { realWidth: 80, realHeight: 80 },
    setPosition(x: number, y: number) {
      Object.assign(this, { x, y });
      return this;
    },
    setCrop: vi.fn(),
  }),
}));

function harness(bars = new Map<number, Phaser.GameObjects.Image>()) {
  const on = vi.fn(),
    off = vi.fn();
  const pulse = {
    destroy: vi.fn(),
    setDepth() {
      return this;
    },
  };
  const image = () => {
    const sprite = {
      alpha: 1,
      destroy: vi.fn(),
      setOrigin: vi.fn(),
      setDisplaySize: vi.fn(),
      setBlendMode: vi.fn(),
      setTint: vi.fn(),
      setAlpha: vi.fn(),
      setDepth: vi.fn(),
    };
    for (const method of [
      sprite.setOrigin,
      sprite.setDisplaySize,
      sprite.setBlendMode,
      sprite.setTint,
      sprite.setDepth,
    ])
      method.mockReturnValue(sprite);
    sprite.setAlpha.mockImplementation((alpha: number) => {
      sprite.alpha = alpha;
      return sprite;
    });
    return sprite;
  };
  const scene = {
    events: { on, off },
    add: {
      rectangle: () => pulse,
      image,
      graphics: () => ({
        clear: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        lineBetween: vi.fn().mockReturnThis(),
        strokeEllipse: vi.fn().mockReturnThis(),
        strokeCircle: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        setBlendMode: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
      }),
      text: () => ({ ...image(), y: 100 }),
    },
  } as unknown as Phaser.Scene;
  const animate = vi.fn(async (targets: object | object[], values: Record<string, number>) => {
    for (const target of Array.isArray(targets) ? targets : [targets])
      Object.assign(target, values);
  });
  const playback = new Playback(
    scene,
    bars,
    {
      sound: { play: vi.fn() },
      reward: vi.fn(),
      combo: vi.fn(),
      setScore: vi.fn(),
      syncProfile: vi.fn(),
    } as unknown as GameShell,
    { add: vi.fn() } as unknown as Phaser.GameObjects.Container,
    vi.fn(),
    animate,
  );
  return { playback, bars, animate, on, off };
}
describe('transcript endpoints before reconcile', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reveals Player Level at run row 7 after 13 lifetime rows, never at run row 10', async () => {
    const profile = new PlayerProfile({
      getItem: (key) =>
        key === PROFILE_KEY
          ? JSON.stringify({ lifetimeRows: 13, lastCounted: { runId: 'old', turnNumber: 1 } })
          : null,
      setItem: vi.fn(),
    });
    const nodes = new Map<
      string,
      {
        textContent: string;
        value: number;
        animate: ReturnType<typeof vi.fn>;
        getAnimations: () => [];
      }
    >();
    const node = (selector: string) => {
      if (!nodes.has(selector))
        nodes.set(selector, {
          textContent: '',
          value: 0,
          animate: vi.fn(),
          getAnimations: () => [],
        });
      const result = nodes.get(selector);
      if (!result) throw Error(`Missing test node: ${selector}`);
      return result;
    };
    vi.stubGlobal('document', { querySelector: node });
    const h = harness();
    const shell = Reflect.get(h.playback, 'shell') as GameShell;
    Reflect.set(shell, 'session', { profile });
    Reflect.set(shell, 'level', node('#level'));
    Reflect.set(shell, 'preferences', { value: { animation: 'normal' } });
    Reflect.set(shell, 'levelChanged', GameShell.prototype.levelChanged);
    Reflect.set(shell, 'syncProfile', GameShell.prototype.syncProfile);
    shell.syncProfile(false);
    for (let rows = 1; rows <= 10; rows++) {
      profile.count(
        { rowsClearedTotal: rows - 1 },
        { runId: 'new', turnNumber: rows, rowsClearedTotal: rows },
      );
      const events: GameEvent[] = [
        { type: 'ScoreChanged', payload: { from: (rows - 1) * 8, to: rows * 8, delta: 8 } },
        ...(rows === 10
          ? [{ type: 'LevelChanged', payload: { fromLevel: 1, toLevel: 2 } } as GameEvent]
          : []),
      ];
      const stages = h.playback.stages(events, TIMING.normal, false);
      expect(node('#level-banner').animate).toHaveBeenCalledTimes(rows > 7 ? 1 : 0);
      for (const stage of stages) await stage();
      expect(node('#level-banner').animate).toHaveBeenCalledTimes(rows >= 7 ? 1 : 0);
      expect(node('#level').textContent).toBe(rows >= 7 ? '3' : '2');
      expect(node('#level-progress').value).toBe((13 + rows) % 10);
    }
    expect(node('#level-banner').textContent).toBe('LEVEL 3');
  });
  it('resets the stage after playback so the next drag cannot inherit a special label', async () => {
    const h = harness();
    h.playback.stage = 'special-guardian-save';
    for (const stage of h.playback.stages(
      [{ type: 'TurnStarted', payload: { turnNumber: 1 } }],
      TIMING.normal,
      false,
    ))
      await stage();
    expect(h.playback.stage).toBe('idle');
  });
  it.each(['normal', 'turbo', 'reduced'] as const)(
    '%s totals ScoreChanged deltas including bonuses and preserves event order',
    async (profile) => {
      const h = harness();
      const reward = vi.fn();
      Reflect.set(Reflect.get(h.playback, 'shell'), 'reward', reward);
      const events = [
        {
          type: 'RowsCleared',
          payload: {
            waveIndex: 1,
            rowIndices: [9],
            removedBarIds: [],
            specials: [],
            pointsAwarded: 8,
          },
        },
        { type: 'ScoreChanged', payload: { from: 0, to: 8, delta: 8 } },
        {
          type: 'BonusAwarded',
          payload: { source: 'spark', blockId: 1, waveIndex: 1, basis: 1, points: 16 },
        },
        { type: 'ScoreChanged', payload: { from: 8, to: 24, delta: 16 } },
      ] as GameEvent[];
      for (const stage of h.playback.stages(events, TIMING[profile], profile === 'reduced'))
        await stage();
      expect(reward).toHaveBeenCalledWith(24, 9, []);
      expect(h.playback.measurements.map((m) => m.event)).toEqual(events.map((e) => e.type));
    },
  );
  it('uses fades around reduced-motion gravity rather than interpolating its position', async () => {
    const bar = {
      x: 0,
      y: 560,
      alpha: 1,
      displayWidth: 80,
      displayHeight: 80,
    } as Phaser.GameObjects.Image;
    const h = harness(new Map([[1, bar]]));
    for (const stage of h.playback.stages(
      [{ type: 'BarsFell', payload: { moves: [{ blockId: 1, fromY: 7, toY: 8 }] } }] as GameEvent[],
      TIMING.reduced,
      true,
    ))
      await stage();
    expect(h.on).not.toHaveBeenCalled();
    expect(h.animate).toHaveBeenCalledWith([bar], { alpha: 0 }, 20, undefined);
    expect(bar.y).toBe(640);
    expect(bar.alpha).toBe(1);
  });
  it('compresses a landing by one pixel and restores the exact engine endpoint', async () => {
    const bar = { x: 0, y: 560, displayWidth: 80, displayHeight: 80 } as Phaser.GameObjects.Image;
    const h = harness(new Map([[1, bar]]));
    for (const stage of h.playback.stages(
      [{ type: 'BarsFell', payload: { moves: [{ blockId: 1, fromY: 7, toY: 8 }] } }] as GameEvent[],
      TIMING.normal,
      false,
    ))
      await stage();
    expect(h.animate).toHaveBeenCalledWith(bar, { displayHeight: 79, y: 641 }, 16, 'Sine.easeOut');
    expect(bar.y).toBe(640);
    expect(bar.displayHeight).toBe(80);
  });
  it.each(['normal', 'turbo'] as const)(
    '%s starts the entire stack together on one distance curve and settles each landing once',
    async (profile) => {
      const h = harness(
        new Map(
          [7, 5, 2].map((row, index) => [
            index + 1,
            { x: index * 80, y: row * 80, displayWidth: 80 } as Phaser.GameObjects.Image,
          ]),
        ),
      );
      const events = [
        { type: 'BarsFell', payload: { moves: [{ blockId: 1, fromY: 7, toY: 8 }] } },
        { type: 'BarsFell', payload: { moves: [{ blockId: 2, fromY: 5, toY: 6 }] } },
        {
          type: 'BarsFell',
          payload: {
            moves: [
              { blockId: 2, fromY: 6, toY: 7 },
              { blockId: 3, fromY: 2, toY: 3 },
            ],
          },
        },
        { type: 'BarsFell', payload: { moves: [{ blockId: 3, fromY: 3, toY: 4 }] } },
        { type: 'BarsFell', payload: { moves: [{ blockId: 3, fromY: 4, toY: 5 }] } },
      ] as GameEvent[];
      const land = Reflect.get(h.playback, 'fx').land;
      h.animate.mockImplementation(async (targets, values) => {
        if (!('value' in values)) {
          for (const target of Array.isArray(targets) ? targets : [targets])
            Object.assign(target, values);
          return;
        }
        const clock = targets as { value: number };
        const update = h.on.mock.calls[0]?.[1] as () => void;
        // Sample a small common displacement: even the late engine mover has started.
        clock.value = Number(values.value) * 0.1;
        update();
        const displacement = [...h.bars.values()].map(
          (bar, index) => bar.y - ([7, 5, 2][index] ?? 0) * 80,
        );
        expect(displacement[0]).toBeGreaterThan(0);
        expect(displacement[1]).toBeCloseTo(displacement[0] ?? 0);
        expect(displacement[2]).toBeCloseTo(displacement[0] ?? 0);
        expect(land).not.toHaveBeenCalled();
        clock.value = Number(values.value) * 0.7;
        update();
        expect(h.bars.get(1)?.y).toBe(8 * 80);
        expect(h.bars.get(3)?.y).toBeLessThan(5 * 80);
        expect(land).toHaveBeenCalledTimes(1);
        Object.assign(clock, values);
        update();
      });
      for (const stage of h.playback.stages(events, TIMING[profile], false)) await stage();
      expect([...h.bars.values()].map((bar) => bar.y)).toEqual([640, 560, 400]);
      expect(land).toHaveBeenCalledTimes(3);
      expect(h.animate).toHaveBeenCalledWith(
        expect.any(Object),
        { value: 3 },
        Math.min(TIMING[profile].fallMax, TIMING[profile].fallMin * 3),
        'Linear',
      );
    },
  );
  it('fades reduced clear light from zero with a bounded peak and slow pulse cadence', async () => {
    const bar = {
      x: 0,
      y: 720,
      displayWidth: 80,
      displayHeight: 80,
      texture: { key: 'crystal-0-1' },
      destroy: vi.fn(),
    } as unknown as Phaser.GameObjects.Image;
    const h = harness(new Map([[1, bar]]));
    const before: number[] = [];
    const assign = h.animate.getMockImplementation();
    h.animate.mockImplementation(async (targets, values) => {
      const target = Array.isArray(targets) ? targets[0] : targets;
      if (target && 'alpha' in target && values.alpha !== undefined)
        before.push(Number(target.alpha));
      await assign?.(targets, values);
    });
    const events = [
      {
        type: 'RowsCleared',
        payload: { waveIndex: 1, rowIndices: [9], removedBarIds: [1], pointsAwarded: 100 },
      },
    ] as GameEvent[];
    for (const stage of h.playback.stages(events, TIMING.reduced, true)) await stage();
    expect(before[0]).toBe(0);
    expect(h.animate).toHaveBeenCalledWith(expect.any(Array), { alpha: 0.3 }, 200, undefined);
    expect(h.animate).toHaveBeenCalledWith(expect.any(Array), { alpha: 0 }, 240, undefined);
    expect(1000 / (TIMING.reduced.charge + TIMING.reduced.clear)).toBeLessThan(3);
  });
  it('ends every merged fall at its last engine toY, including late and early finishers', async () => {
    const h = harness(
      new Map(
        [1, 2, 3].map((id) => [id, { x: 0, y: 0, displayWidth: 80 } as Phaser.GameObjects.Image]),
      ),
    );
    const moves = [
      [
        { blockId: 1, fromY: 1, toY: 2 },
        { blockId: 2, fromY: 3, toY: 4 },
      ],
      [
        { blockId: 1, fromY: 2, toY: 3 },
        { blockId: 3, fromY: 0, toY: 1 },
      ],
      [
        { blockId: 1, fromY: 3, toY: 4 },
        { blockId: 3, fromY: 1, toY: 2 },
      ],
    ];
    const events = moves.map((moves) => ({ type: 'BarsFell', payload: { moves } })) as GameEvent[];
    const stages = h.playback.stages(events, TIMING.normal, false);
    expect(stages).toHaveLength(1);
    await stages[0]?.();
    expect([...h.bars.values()].map((bar) => bar.y)).toEqual([320, 320, 160]);
    expect(h.on).toHaveBeenCalledWith('update', expect.any(Function));
    expect(h.off).toHaveBeenCalledWith('update', h.on.mock.calls[0]?.[1]);
  });
  it('uses each insertion y and each shift destination from the transcript', async () => {
    const h = harness(new Map([[1, { y: 400 } as Phaser.GameObjects.Image]]));
    const events = [
      { type: 'BoardShiftedUp', payload: { barIds: [1], toRows: [4] } },
      {
        type: 'RowInserted',
        payload: {
          bars: [
            { id: 2, x: 0, y: 7 },
            { id: 3, x: 1, y: 8 },
          ],
        },
      },
    ] as GameEvent[];
    for (const stage of h.playback.stages(events, TIMING.normal, false)) await stage();
    expect([...h.bars.values()].map((bar) => bar.y)).toEqual([320, 560, 640]);
    expect(h.animate).toHaveBeenCalledWith(expect.any(Object), { y: 560 }, 234, undefined);
  });
});
