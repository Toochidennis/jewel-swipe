/**
 * CR-004 §8.3–8.4 (contract 3.0.0): the Effect Phase and turn-tail grammar of
 * validateTranscript, checks V-1..V-10. Each scenario is a well-formed turn; each rejection
 * mutates one of them.
 */
import { describe, expect, it } from 'vitest';
import { validateTranscript } from '../src/index';

type Json = ReturnType<typeof JSON.parse>;
type Special = [number, string];

const issues = (r: { ok: boolean; issues?: readonly string[] }) =>
  (r.ok ? [] : [...(r.issues ?? [])]).join('\n');
const ev = (type: string, payload: Json): Json => ({ type, turn: 1, sequence: 0, payload });

/** Numbers sequences and BarsFell ticks, and chains every ScoreChanged from its delta. */
const finish = (events: Json[]): Json[] => {
  let score = 0;
  let tick = 0;
  return events.map((e, i) => {
    const payload = { ...e.payload };
    if (e.type === 'BarsFell') payload.tickNumber = ++tick;
    if (e.type === 'ScoreChanged') {
      payload.from = score;
      score += payload.delta;
      payload.to = score;
    }
    return { ...e, turn: 1, sequence: i, payload };
  });
};
const check = (events: Json[]) => issues(validateTranscript(finish(events)));

// ---------------------------------------------------------------- event builders

const fell = (blockId: number) =>
  ev('BarsFell', { tickNumber: 0, moves: [{ blockId, fromY: 8, toY: 9 }] });
const cleared = (k: number, removedBarIds: number[], points: number, specials: Special[]) =>
  ev('RowsCleared', {
    waveIndex: k,
    rowIndices: [9],
    removedBarIds,
    pointsAwarded: points,
    specials: specials.map(([blockId, kind]) => ({ blockId, kind })),
  });
const sc = (delta: number) => ev('ScoreChanged', { from: 0, to: 0, delta });
const act = (blockId: number, kind: string, depth = 1, k = 1, by: number | null = null) =>
  ev('SpecialActivated', { blockId, kind, depth, waveIndex: k, byBlockId: by });
/** A §5 area of the right shape per removal kind (geometry is not cross-checked by V-rules). */
const AREAS: Record<string, Json> = {
  beam: { shape: 'beam', columns: [3], rows: [5, 6, 7, 8], fallback: null },
  nova: { shape: 'box', xFrom: 0, xTo: 3, yFrom: 7, yTo: 9 },
  comet: { shape: 'row', row: 5 },
  drill: {
    shape: 'drill',
    columns: [2],
    hits: [{ column: 2, blockId: null, row: null }],
    fallback: null,
  },
  prism: { shape: 'style', styleId: 2, cap: 4 },
};
const targeted = (blockId: number, kind: string, targetBarIds: number[], depth = 1, k = 1) =>
  ev('SpecialTargeted', {
    blockId,
    kind,
    depth,
    waveIndex: k,
    area: JSON.parse(JSON.stringify(AREAS[kind])) as Json,
    targetBarIds,
  });
const removed = (removals: [number, number, string?][], depth = 1, k = 1) =>
  ev('BarsRemovedByEffect', {
    depth,
    waveIndex: k,
    removals: removals.map(([blockId, byBlockId, special]) =>
      special === undefined ? { blockId, byBlockId } : { blockId, byBlockId, special },
    ),
  });
const pulled = (blockId: number, movedId: number, depth = 1, k = 1) =>
  ev('BarsPulled', {
    blockId,
    depth,
    waveIndex: k,
    row: 7,
    anchorX: 3,
    moves: [{ blockId: movedId, fromX: 0, toX: 1 }],
  });
const bonus = (source: string, blockId: number | null, basis: number, points: number, k = 1) =>
  ev('BonusAwarded', { source, blockId, waveIndex: k, basis, points });
const charged = (blockId: number, depth = 1, k = 1) =>
  ev('GuardianCharged', { blockId, depth, waveIndex: k });
const fizzled = (
  blockId: number,
  kind: string,
  reason: string,
  depth: number | null = 1,
  k: number | null = 1,
) => ev('SpecialFizzled', { blockId, kind, reason, depth, waveIndex: k });
const aged = (blockId: number) => ev('BountiesAged', { bars: [{ blockId, fromAge: 0, toAge: 1 }] });
const spent = (ids: number[]) => ev('GuardianSpent', { removedBarIds: ids });

const START = () => [
  ev('TurnStarted', { turnNumber: 1 }),
  ev('MoveCommitted', { blockId: 4, fromX: 2, toX: 4 }),
];
const INSERT = () => [
  ev('BoardShiftedUp', { barIds: [], fromRows: [], toRows: [] }),
  ev('RowInserted', {
    previewId: 1,
    bars: [
      { id: 40, x: 0, y: 9, length: 1, styleId: 4 },
      { id: 41, x: 2, y: 9, length: 3, styleId: 0, special: 'spark' },
      { id: 42, x: 6, y: 9, length: 2, styleId: 1 },
    ],
  }),
];
const PREVIEW = () =>
  ev('PreviewLocked', {
    previewId: 2,
    rowDefinition: {
      previewId: 2,
      bars: [
        { x: 0, length: 2, styleId: 2 },
        { x: 3, length: 4, styleId: 3 },
      ],
    },
  });

/** A slide turn: wave 1 clears bars 1–4 with `specials`, then `effects`, insertion, `tail`. */
const turn = (specials: Special[], effects: Json[], tail: Json[] = [], post: Json[] = []) => [
  ...START(),
  fell(4),
  cleared(1, [1, 2, 3, 4], 8, specials),
  sc(8),
  ...effects,
  ...INSERT(),
  ...post,
  ...tail,
  PREVIEW(),
];

// ---------------------------------------------------------------- scenarios

/** Spark + Beam; the Beam removes a Nova, which (depth 2) removes a Comet that fizzles. */
const chainTurn = () =>
  turn(
    [
      [1, 'spark'],
      [2, 'beam'],
    ],
    [
      act(1, 'spark'),
      bonus('spark', 1, 1, 16),
      sc(16),
      act(2, 'beam'),
      targeted(2, 'beam', [5, 6]),
      removed([
        [5, 2],
        [6, 2, 'nova'],
      ]),
      act(6, 'nova', 2, 1, 2),
      targeted(6, 'nova', [7], 2),
      removed([[7, 6, 'comet']], 2),
      fizzled(7, 'comet', 'DEPTH_LIMIT', 2),
      bonus('resonance', null, 3, 32),
      sc(32),
    ],
  );

/** Three Surges (the third over the cap) and an age-3 Bounty. */
const bookTurn = () =>
  turn(
    [
      [1, 'surge'],
      [2, 'surge'],
      [3, 'surge'],
      [4, 'bounty'],
    ],
    [
      act(1, 'surge'),
      bonus('surge', 1, 8, 8),
      sc(8),
      act(2, 'surge'),
      bonus('surge', 2, 8, 8),
      sc(8),
      act(3, 'surge'),
      fizzled(3, 'surge', 'CAP_REACHED'),
      act(4, 'bounty'),
      bonus('bounty', 4, 3, 40),
      sc(40),
      bonus('resonance', null, 3, 32),
      sc(32),
    ],
  );

/** Guardian charges, Prism removes 4, Magnet pulls; then the full tail with a Guardian spend. */
const guardianTurn = () =>
  turn(
    [
      [1, 'guardian'],
      [2, 'prism'],
      [3, 'magnet'],
    ],
    [
      act(1, 'guardian'),
      charged(1),
      act(2, 'prism'),
      targeted(2, 'prism', [5, 6, 7, 8]),
      removed([
        [5, 2],
        [6, 2],
        [7, 2],
        [8, 2],
      ]),
      act(3, 'magnet'),
      pulled(3, 9),
      bonus('resonance', null, 2, 16),
      sc(16),
    ],
    // the validator does not track rowsClearedTotal, so LevelChanged only needs a wave
    [
      aged(9),
      ev('LevelChanged', { fromLevel: 1, toLevel: 2 }),
      spent([41]),
      fizzled(41, 'spark', 'GUARDIAN', null, null),
    ],
  );

/** A Comet with no targets and a Magnet with no moves: no resonance. */
const fizzleTurn = () =>
  turn(
    [
      [1, 'comet'],
      [2, 'magnet'],
    ],
    [
      act(1, 'comet'),
      targeted(1, 'comet', []),
      fizzled(1, 'comet', 'NO_TARGET'),
      act(2, 'magnet'),
      fizzled(2, 'magnet', 'NO_TARGET'),
    ],
  );

/** Beam + Prism at one depth: Prism may take 6; bar 5 is credited to the lower id (Beam). */
const comboTurn = () =>
  turn(
    [
      [1, 'beam'],
      [2, 'prism'],
    ],
    [
      act(1, 'beam'),
      targeted(1, 'beam', [5]),
      act(2, 'prism'),
      {
        ...targeted(2, 'prism', [5, 6, 7, 8, 9, 10]),
        payload: {
          ...targeted(2, 'prism', [5, 6, 7, 8, 9, 10]).payload,
          area: { shape: 'style', styleId: 2, cap: 6 },
        },
      },
      removed([
        [5, 1],
        [6, 2],
        [7, 2],
        [8, 2],
        [9, 2],
        [10, 2],
      ]),
      bonus('resonance', null, 2, 16),
      sc(16),
    ],
  );

/** Wave 2 after insertion: a Spark on inserted bar 41 pays 16 × min(2, 3). */
const secondWaveTurn = () =>
  turn(
    [],
    [],
    [],
    [
      fell(41),
      cleared(2, [40, 41, 42], 24, [[41, 'spark']]),
      sc(24),
      act(41, 'spark', 1, 2),
      bonus('spark', 41, 2, 32, 2),
      sc(32),
    ],
  );

const indexOf = (events: Json[], type: string, nth = 0): number => {
  const all = events.flatMap((e, i) => (e.type === type ? [i] : []));
  const i = all[nth];
  if (i === undefined) throw new Error(`no ${type} #${nth}`);
  return i;
};
const payloadOf = (events: Json[], type: string, nth = 0): Json =>
  events[indexOf(events, type, nth)].payload;

// ---------------------------------------------------------------- accepted turns

describe('§8.3 grammar: well-formed Effect Phases and tails are accepted', () => {
  it.each([
    ['a two-depth chain with a DEPTH_LIMIT fizzle and resonance', chainTurn],
    ['Surge cap and Bounty bonuses', bookTurn],
    ['Guardian charge, Prism, Magnet and the full tail with a Guardian spend', guardianTurn],
    ['NO_TARGET fizzles (no resonance)', fizzleTurn],
    ['the Prism combo cap of 6 and lowest-source crediting', comboTurn],
    ['an Effect Phase in a post-insertion wave 2', secondWaveTurn],
  ])('%s', (_, build) => {
    expect(check(build())).toBe('');
  });

  it('accepts a depth 2 whose removals carry no special (no DepthLimit)', () => {
    const e = chainTurn();
    payloadOf(e, 'BarsRemovedByEffect', 1).removals = [{ blockId: 7, byBlockId: 6 }];
    e.splice(indexOf(e, 'SpecialFizzled'), 1);
    expect(check(e)).toBe('');
  });

  it('accepts a tail with only BountiesAged', () => {
    const e = guardianTurn();
    e.splice(indexOf(e, 'LevelChanged'), 3);
    expect(check(e)).toBe('');
  });
});

// ---------------------------------------------------------------- rejections

type Mutation = [string, () => Json[], (e: Json[]) => void, string];

const mutations: Mutation[] = [
  // Codex WU1 review: companion events carry their activation's bar, kind, depth and wave (V-1)
  ...(
    [
      ['GuardianCharged waveIndex', guardianTurn, 'GuardianCharged', { waveIndex: 99 }],
      ['GuardianCharged depth', guardianTurn, 'GuardianCharged', { depth: 2 }],
      ['BarsPulled waveIndex', guardianTurn, 'BarsPulled', { waveIndex: 99 }],
      ['CAP_REACHED fizzle kind', bookTurn, 'SpecialFizzled', { kind: 'spark' }],
      ['CAP_REACHED fizzle waveIndex', bookTurn, 'SpecialFizzled', { waveIndex: 99 }],
      ['CAP_REACHED fizzle depth', bookTurn, 'SpecialFizzled', { depth: 2 }],
      ['removal NO_TARGET fizzle kind', fizzleTurn, 'SpecialFizzled', { kind: 'spark' }],
      ['removal NO_TARGET fizzle depth', fizzleTurn, 'SpecialFizzled', { depth: 2 }],
      ['removal NO_TARGET fizzle waveIndex', fizzleTurn, 'SpecialFizzled', { waveIndex: 99 }],
    ] as const
  ).map(([name, scenario, type, patch]): Mutation => [
    `V-1 ${name} differs from its activation`,
    scenario,
    (e) => Object.assign(payloadOf(e, type), patch),
    `${type} must match its activation's bar, kind, depth and wave`,
  ]),
  ...(
    [
      ['kind', { kind: 'spark' }],
      ['depth', { depth: 2 }],
      ['waveIndex', { waveIndex: 99 }],
    ] as const
  ).map(([field, patch]): Mutation => [
    `V-1 Magnet NO_TARGET fizzle with a wrong ${field}`,
    fizzleTurn,
    (e) => Object.assign(payloadOf(e, 'SpecialFizzled', 1), patch),
    "SpecialFizzled must match its activation's bar, kind, depth and wave",
  ]),
  [
    'V-3 Magnet fizzle with another reason',
    fizzleTurn,
    (e) => (payloadOf(e, 'SpecialFizzled', 1).reason = 'CAP_REACHED'),
    'a Magnet without moves must fizzle NO_TARGET',
  ],
  [
    'V-7 a lone Prism reports area cap 6',
    guardianTurn,
    (e) => (payloadOf(e, 'SpecialTargeted').area.cap = 6),
    'Prism area.cap must be 4 here',
  ],
  [
    'V-7 a combo Prism reports area cap 4',
    comboTurn,
    (e) => (payloadOf(e, 'SpecialTargeted', 1).area.cap = 4),
    'Prism area.cap must be 6 here',
  ],
  [
    'V-3 GUARDIAN fizzles out of id order',
    guardianTurn,
    (e) => {
      payloadOf(e, 'GuardianSpent').removedBarIds = [40, 41];
      e.splice(indexOf(e, 'PreviewLocked'), 0, fizzled(40, 'spark', 'GUARDIAN', null, null));
    },
    'GUARDIAN fizzles must be in id order',
  ],
  // V-1: the current waveIndex, depths 1 or 2 in place
  [
    'V-1 activation with another waveIndex',
    chainTurn,
    (e) => (payloadOf(e, 'SpecialActivated').waveIndex = 2),
    "depth-1 activations must equal the wave's cleared specials",
  ],
  [
    'V-1 depth-1 activation marked depth 2',
    chainTurn,
    (e) => Object.assign(payloadOf(e, 'SpecialActivated'), { depth: 2, byBlockId: 9 }),
    "depth-1 activations must equal the wave's cleared specials",
  ],
  [
    'V-1 effect event left outside the phase',
    chainTurn,
    (e) => (payloadOf(e, 'SpecialActivated').waveIndex = 2),
    "SpecialActivated outside its wave's Effect Phase",
  ],
  // V-2: activations equal the specials / removals; DepthLimit equals depth-2 removals
  [
    'V-2 missing depth-1 activation',
    chainTurn,
    (e) => e.splice(indexOf(e, 'SpecialActivated'), 3),
    "depth-1 activations must equal the wave's cleared specials",
  ],
  [
    'V-2 activation of the wrong kind',
    chainTurn,
    (e) => (payloadOf(e, 'RowsCleared').specials[0].kind = 'bounty'),
    "depth-1 activations must equal the wave's cleared specials",
  ],
  [
    'V-2 depth-2 activation credited to the wrong bar',
    chainTurn,
    (e) => (payloadOf(e, 'SpecialActivated', 2).byBlockId = 1),
    'depth-2 activations must equal the depth-1 removals that carry a special',
  ],
  [
    'V-2 missing DEPTH_LIMIT fizzle',
    chainTurn,
    (e) => e.splice(indexOf(e, 'SpecialFizzled'), 1),
    'expected SpecialFizzled(DEPTH_LIMIT) for bar 7',
  ],
  ...(
    [
      ['blockId', { blockId: 8 }],
      ['kind', { kind: 'beam' }],
      ['reason', { reason: 'NO_TARGET' }],
      ['waveIndex', { waveIndex: 2 }],
    ] as const
  ).map(([field, patch]): Mutation => [
    `V-2 DEPTH_LIMIT fizzle with a wrong ${field}`,
    chainTurn,
    (e) => Object.assign(payloadOf(e, 'SpecialFizzled'), patch),
    'DEPTH_LIMIT fizzles must match the depth-2 removals, in id order',
  ]),
  // V-3: group order and id order
  [
    'V-3 bookkeeping after a removal',
    chainTurn,
    (e) => {
      const book = e.splice(indexOf(e, 'SpecialActivated'), 3);
      e.splice(indexOf(e, 'BarsRemovedByEffect') + 1, 0, ...book);
    },
    "depth-1 activations must equal the wave's cleared specials",
  ],
  [
    'V-3 bookkeeping activations out of id order',
    bookTurn,
    (e) => {
      const first = e.splice(indexOf(e, 'SpecialActivated'), 3);
      e.splice(indexOf(e, 'ScoreChanged', 1) + 1, 0, ...first);
    },
    'activations of one group must be in id order',
  ],
  [
    'V-3 removal activations out of id order',
    comboTurn,
    (e) => {
      const beam = e.splice(indexOf(e, 'SpecialActivated'), 2);
      e.splice(indexOf(e, 'SpecialTargeted') + 1, 0, ...beam);
    },
    'activations of one group must be in id order',
  ],
  [
    'V-3 missing SpecialTargeted',
    chainTurn,
    (e) => e.splice(indexOf(e, 'SpecialTargeted'), 1),
    'expected SpecialTargeted for bar 2',
  ],
  ...(
    [
      ['blockId', { blockId: 3 }],
      ['kind', { kind: 'nova', area: AREAS.nova }],
      ['depth', { depth: 2 }],
      ['waveIndex', { waveIndex: 2 }],
    ] as const
  ).map(([field, patch]): Mutation => [
    `V-3 SpecialTargeted with a wrong ${field}`,
    chainTurn,
    (e) => Object.assign(payloadOf(e, 'SpecialTargeted'), patch),
    'SpecialTargeted must match its activation',
  ]),
  [
    'V-3 empty targets without a NO_TARGET fizzle',
    fizzleTurn,
    (e) => e.splice(indexOf(e, 'SpecialFizzled'), 1),
    'expected SpecialFizzled(NO_TARGET)',
  ],
  [
    'V-3 empty targets with another fizzle reason',
    fizzleTurn,
    (e) => (payloadOf(e, 'SpecialFizzled').reason = 'CAP_REACHED'),
    'an empty target list must fizzle NO_TARGET',
  ],
  [
    'V-3 Magnet with neither BarsPulled nor a fizzle',
    fizzleTurn,
    (e) => e.splice(indexOf(e, 'SpecialFizzled', 1), 1),
    'expected BarsPulled or SpecialFizzled(NO_TARGET)',
  ],
  [
    'V-3 Magnet fizzle naming another bar',
    fizzleTurn,
    (e) => (payloadOf(e, 'SpecialFizzled', 1).blockId = 1),
    "SpecialFizzled must match its activation's bar, kind, depth and wave",
  ],
  [
    'V-3 BarsPulled naming another Magnet',
    guardianTurn,
    (e) => (payloadOf(e, 'BarsPulled').blockId = 2),
    "BarsPulled must match its activation's bar, kind, depth and wave",
  ],
  [
    'V-3 BarsPulled at the wrong depth',
    guardianTurn,
    (e) => (payloadOf(e, 'BarsPulled').depth = 2),
    "BarsPulled must match its activation's bar, kind, depth and wave",
  ],
  // V-4: union of the targets, credited to the lowest source
  [
    'V-4 missing BarsRemovedByEffect',
    chainTurn,
    (e) => e.splice(indexOf(e, 'BarsRemovedByEffect'), 1),
    'expected BarsRemovedByEffect for the depth',
  ],
  [
    'V-4 credit to a higher source',
    comboTurn,
    (e) => (payloadOf(e, 'BarsRemovedByEffect').removals[0].byBlockId = 2),
    'removals must be the union of the targets, credited to the lowest source',
  ],
  [
    'V-4 a removal no source targeted',
    comboTurn,
    (e) => payloadOf(e, 'BarsRemovedByEffect').removals.push({ blockId: 11, byBlockId: 2 }),
    'removals must be the union of the targets, credited to the lowest source',
  ],
  [
    'V-4 a removal with another blockId',
    comboTurn,
    (e) => (payloadOf(e, 'BarsRemovedByEffect').removals[5].blockId = 11),
    'removals must be the union of the targets, credited to the lowest source',
  ],
  [
    'V-4 removals at the wrong depth',
    comboTurn,
    (e) => (payloadOf(e, 'BarsRemovedByEffect').depth = 2),
    'removals must be the union of the targets, credited to the lowest source',
  ],
  [
    'V-4 removals with the wrong waveIndex',
    comboTurn,
    (e) => (payloadOf(e, 'BarsRemovedByEffect').waveIndex = 2),
    'removals must be the union of the targets, credited to the lowest source',
  ],
  [
    'V-4 BarsRemovedByEffect without targets',
    fizzleTurn,
    (e) => e.splice(indexOf(e, 'SpecialFizzled') + 1, 0, removed([[5, 1]])),
    'BarsRemovedByEffect without targets',
  ],
  // V-5: each bonus is directly followed by its ScoreChanged
  [
    'V-5 bonus without its ScoreChanged',
    chainTurn,
    (e) => e.splice(indexOf(e, 'BonusAwarded') + 1, 1),
    'expected the bonus ScoreChanged',
  ],
  [
    'V-5 bonus ScoreChanged with another delta',
    chainTurn,
    (e) => (payloadOf(e, 'ScoreChanged', 1).delta = 8),
    'ScoreChanged.delta must equal BonusAwarded.points',
  ],
  // V-6: bonus formulas
  [
    'V-6 spark with the wrong basis',
    chainTurn,
    (e) => Object.assign(payloadOf(e, 'BonusAwarded'), { basis: 2, points: 32 }),
    'BonusAwarded for spark must follow its formula',
  ],
  [
    'V-6 spark with the wrong points',
    chainTurn,
    (e) => (payloadOf(e, 'BonusAwarded').points = 32),
    'BonusAwarded for spark must follow its formula',
  ],
  [
    'V-6 bonus with the wrong source',
    chainTurn,
    (e) => (payloadOf(e, 'BonusAwarded').source = 'bounty'),
    'BonusAwarded for spark must follow its formula',
  ],
  [
    'V-6 bonus naming another bar',
    chainTurn,
    (e) => (payloadOf(e, 'BonusAwarded').blockId = 2),
    'BonusAwarded for spark must follow its formula',
  ],
  [
    'V-6 bonus with another waveIndex',
    chainTurn,
    (e) => (payloadOf(e, 'BonusAwarded').waveIndex = 2),
    'BonusAwarded for spark must follow its formula',
  ],
  [
    'V-6 surge basis other than P_k',
    bookTurn,
    (e) => Object.assign(payloadOf(e, 'BonusAwarded'), { basis: 16, points: 16 }),
    'BonusAwarded for surge must follow its formula',
  ],
  [
    'V-6 surge points other than P_k',
    bookTurn,
    (e) => (payloadOf(e, 'BonusAwarded').points = 16),
    'BonusAwarded for surge must follow its formula',
  ],
  [
    'V-6 a third Surge paid',
    bookTurn,
    (e) => e.splice(indexOf(e, 'SpecialFizzled'), 1, bonus('surge', 3, 8, 8), sc(8)),
    'expected SpecialFizzled(CAP_REACHED)',
  ],
  [
    'V-6 a capped Surge fizzling for another reason',
    bookTurn,
    (e) => (payloadOf(e, 'SpecialFizzled').reason = 'NO_TARGET'),
    'a Surge over the cap must fizzle CAP_REACHED',
  ],
  [
    'V-6 a capped Surge fizzle naming another bar',
    bookTurn,
    (e) => (payloadOf(e, 'SpecialFizzled').blockId = 2),
    "SpecialFizzled must match its activation's bar, kind, depth and wave",
  ],
  [
    'V-6 bounty basis 9',
    bookTurn,
    (e) => Object.assign(payloadOf(e, 'BonusAwarded', 2), { basis: 9, points: 88 }),
    'BonusAwarded for bounty must follow its formula',
  ],
  [
    'V-6 bounty points off its basis',
    bookTurn,
    (e) => (payloadOf(e, 'BonusAwarded', 2).points = 48),
    'BonusAwarded for bounty must follow its formula',
  ],
  [
    'V-6 missing bookkeeping bonus',
    secondWaveTurn,
    (e) => e.splice(indexOf(e, 'BonusAwarded'), 2),
    'expected BonusAwarded for bar 41',
  ],
  [
    'V-6 missing resonance',
    chainTurn,
    (e) => e.splice(indexOf(e, 'BonusAwarded', 1), 2),
    'expected the resonance BonusAwarded',
  ],
  ...(
    [
      ['source', { source: 'spark', blockId: 1 }],
      ['waveIndex', { waveIndex: 2 }],
      ['basis', { basis: 2, points: 16 }],
      ['points', { points: 48 }],
    ] as const
  ).map(([field, patch]): Mutation => [
    `V-6 resonance with a wrong ${field}`,
    chainTurn,
    (e) => Object.assign(payloadOf(e, 'BonusAwarded', 1), patch),
    'resonance must be basis 3, points 32',
  ]),
  [
    'V-6 Guardian is not counted for resonance',
    guardianTurn,
    (e) => Object.assign(payloadOf(e, 'BonusAwarded'), { basis: 3, points: 32 }),
    'resonance must be basis 2, points 16',
  ],
  [
    'V-6 resonance with fewer than 2 effective activations',
    fizzleTurn,
    (e) =>
      e.splice(indexOf(e, 'SpecialFizzled', 1) + 1, 0, bonus('resonance', null, 1, 16), sc(16)),
    'unexpected BonusAwarded after the Effect Phase',
  ],
  // V-7: Prism cap
  [
    'V-7 Prism over 4 without a co-removal',
    guardianTurn,
    (e) => {
      payloadOf(e, 'SpecialTargeted').targetBarIds = [5, 6, 7, 8, 10];
      payloadOf(e, 'BarsRemovedByEffect').removals.push({ blockId: 10, byBlockId: 2 });
    },
    'Prism may target at most 4 bars here',
  ],
  [
    'V-7 Prism over 6 with a co-removal',
    comboTurn,
    (e) => {
      payloadOf(e, 'SpecialTargeted', 1).targetBarIds = [5, 6, 7, 8, 9, 10, 11];
      payloadOf(e, 'BarsRemovedByEffect').removals.push({ blockId: 11, byBlockId: 2 });
    },
    'Prism may target at most 6 bars here',
  ],
  // Guardian charge
  [
    'Guardian without GuardianCharged',
    guardianTurn,
    (e) => e.splice(indexOf(e, 'GuardianCharged'), 1),
    'expected GuardianCharged',
  ],
  [
    'GuardianCharged naming another bar',
    guardianTurn,
    (e) => (payloadOf(e, 'GuardianCharged').blockId = 2),
    "GuardianCharged must match its activation's bar, kind, depth and wave",
  ],
  [
    'GuardianCharged at the wrong depth',
    guardianTurn,
    (e) => (payloadOf(e, 'GuardianCharged').depth = 2),
    "GuardianCharged must match its activation's bar, kind, depth and wave",
  ],
  // V-8: F-02 extended to effect and Guardian removals
  [
    'V-8 target already cleared by the wave',
    chainTurn,
    (e) => (payloadOf(e, 'SpecialTargeted').targetBarIds = [3, 5, 6]),
    'bar 3 was already removed',
  ],
  [
    'V-8 pulled bar already removed by an effect',
    guardianTurn,
    (e) => (payloadOf(e, 'BarsPulled').moves[0].blockId = 5),
    'bar 5 was already removed',
  ],
  [
    'V-8 aged bar already removed by an effect',
    guardianTurn,
    (e) => (payloadOf(e, 'BountiesAged').bars[0].blockId = 6),
    'bar 6 was already removed',
  ],
  [
    'V-8 Guardian spend of a bar removed by an effect',
    guardianTurn,
    (e) => (payloadOf(e, 'GuardianSpent').removedBarIds = [7, 41]),
    'bar 7 was already removed',
  ],
  [
    'V-8 Guardian-removed bar referenced again',
    guardianTurn,
    (e) => {
      e.splice(indexOf(e, 'BountiesAged'), 1);
      e.splice(indexOf(e, 'SpecialFizzled') + 1, 0, aged(41));
    },
    'bar 41 was already removed',
  ],
  // V-9: Guardian spend
  [
    'V-9 Guardian spend ending in GameEnded',
    guardianTurn,
    (e) => e.splice(e.length - 1, 1, ev('GameEnded', { reason: 'TOP_ROW_OCCUPIED' })),
    'a Guardian spend must end the turn with PreviewLocked',
  ],
  [
    'V-9 two GuardianCharged in one turn',
    () =>
      turn(
        [
          [1, 'guardian'],
          [2, 'guardian'],
        ],
        [act(1, 'guardian'), charged(1), act(2, 'guardian'), charged(2)],
      ),
    () => undefined,
    'at most one GuardianCharged per turn',
  ],
  [
    'V-9 two GuardianSpent in one turn',
    guardianTurn,
    (e) => e.splice(indexOf(e, 'GuardianSpent') + 1, 0, spent([42])),
    'at most one GuardianSpent per turn',
  ],
  [
    'V-9 GUARDIAN fizzle for a bar the spend did not remove',
    guardianTurn,
    (e) => (payloadOf(e, 'SpecialFizzled').blockId = 99),
    'a GUARDIAN fizzle must reference a bar removed by GuardianSpent',
  ],
  [
    'V-9 GUARDIAN fizzle without a spend',
    guardianTurn,
    (e) => e.splice(indexOf(e, 'GuardianSpent'), 1),
    'a GUARDIAN fizzle must follow GuardianSpent',
  ],
  [
    'V-9 GUARDIAN fizzle in the pre-insertion body',
    chainTurn,
    (e) => e.splice(indexOf(e, 'BoardShiftedUp'), 0, fizzled(3, 'spark', 'GUARDIAN', null, null)),
    'SpecialFizzled is not allowed here',
  ],
  [
    'V-9 a non-GUARDIAN fizzle after the spend',
    guardianTurn,
    (e) => e.splice(indexOf(e, 'PreviewLocked'), 0, fizzled(42, 'spark', 'NO_TARGET')),
    "SpecialFizzled outside its wave's Effect Phase",
  ],
  // Tail order
  [
    'tail: LevelChanged before BountiesAged',
    guardianTurn,
    (e) => {
      const [level] = e.splice(indexOf(e, 'LevelChanged'), 1);
      e.splice(indexOf(e, 'BountiesAged'), 0, level);
    },
    'must end with GameEnded, or PreviewLocked',
  ],
  [
    'tail: GuardianSpent before BountiesAged',
    guardianTurn,
    (e) => {
      const [aging] = e.splice(indexOf(e, 'BountiesAged'), 1);
      e.splice(indexOf(e, 'PreviewLocked'), 0, aging);
    },
    'must end with GameEnded, or PreviewLocked',
  ],
  // V-10: effect events neither reset nor satisfy F-01; effects only inside a wave's phase
  [
    'V-10 a second wave after effects without a fall',
    chainTurn,
    (e) => e.splice(indexOf(e, 'BoardShiftedUp'), 0, cleared(2, [20], 24, []), sc(24)),
    'RowsCleared without a BarsFell since the last action, insertion or wave',
  ],
  [
    'V-10 effect events with no wave',
    () => turn([], []),
    (e) => e.splice(indexOf(e, 'BoardShiftedUp'), 0, bonus('spark', 3, 1, 16), sc(16)),
    "BonusAwarded outside its wave's Effect Phase",
  ],
  [
    'V-10 bonus ScoreChanged with no wave',
    () => turn([], []),
    (e) => e.splice(indexOf(e, 'BoardShiftedUp'), 0, bonus('spark', 3, 1, 16), sc(16)),
    "ScoreChanged outside its wave's Effect Phase",
  ],
  [
    'an Effect Phase cut off at the end of the transcript',
    secondWaveTurn,
    (e) => e.splice(indexOf(e, 'BonusAwarded')),
    'expected BonusAwarded for bar 41',
  ],
];

describe('§8.4 V-1..V-10: each rule is enforced', () => {
  it.each(mutations)('rejects %s', (_, build, mutate, expected) => {
    const e = build();
    mutate(e);
    expect(check(e)).toContain(expected);
  });
});
