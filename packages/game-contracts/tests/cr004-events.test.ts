/**
 * CR-004 §8.1–8.2 (contract 3.0.0): payload shapes of RowsCleared.specials, RowInserted
 * specials and the nine new events.
 */
import { describe, expect, it } from 'vitest';
import { validateEvent } from '../src/index';
import { clone } from './helpers';

type Json = ReturnType<typeof JSON.parse>;
const issues = (r: { ok: boolean; issues?: readonly string[] }) =>
  (r.ok ? [] : [...(r.issues ?? [])]).join('\n');
const ev = (type: string, payload: Json): Json => ({ type, turn: 1, sequence: 3, payload });

type Case = [string, (p: Json) => void, string];

/** For each event type: valid payloads, then mutations of the first with the issue they raise. */
const SPECS: Record<string, { valid: Json[]; cases: Case[] }> = {
  RowsCleared: {
    valid: [
      {
        waveIndex: 1,
        rowIndices: [9],
        removedBarIds: [1, 2, 3, 4],
        pointsAwarded: 8,
        specials: [
          { blockId: 1, kind: 'spark' },
          { blockId: 3, kind: 'beam' },
        ],
      },
      { waveIndex: 1, rowIndices: [9], removedBarIds: [1], pointsAwarded: 8, specials: [] },
    ],
    cases: [
      ['specials missing', (p) => delete p.specials, 'payload: missing field "specials"'],
      ['specials not an array', (p) => (p.specials = {}), 'payload.specials: expected array'],
      ['special not an object', (p) => (p.specials[0] = 1), 'payload.specials[0]: expected object'],
      [
        'special without blockId',
        (p) => (p.specials[0] = { kind: 'spark' }),
        'payload.specials: blockIds must be strictly ascending positive integers',
      ],
      [
        'unknown kind',
        (p) => (p.specials[0].kind = 'laser'),
        'payload.specials[0].kind: expected a special kind',
      ],
      [
        'extra field',
        (p) => (p.specials[0].bountyAge = 0),
        'payload.specials[0]: unexpected field "bountyAge"',
      ],
      [
        'specials out of id order',
        (p) => p.specials.reverse(),
        'payload.specials: blockIds must be strictly ascending positive integers',
      ],
      [
        'special bar that was not removed',
        (p) => (p.specials[1].blockId = 5),
        'payload.specials: every special bar must be one of the removed bars',
      ],
      [
        'malformed removedBarIds',
        (p) => (p.removedBarIds = 'x'),
        'payload.removedBarIds: expected non-empty strictly ascending positive integers',
      ],
    ],
  },
  RowInserted: {
    valid: [
      {
        previewId: 4,
        bars: [
          { id: 40, x: 0, y: 9, length: 2, styleId: 0, special: 'bounty', bountyAge: 0 },
          { id: 41, x: 3, y: 9, length: 4, styleId: 1 },
        ],
      },
    ],
    cases: [
      [
        'two special bars (S-3)',
        (p) => (p.bars[1].special = 'spark'),
        'payload.bars: at most one segment may carry a special',
      ],
      [
        'inserted Bounty without age',
        (p) => delete p.bars[0].bountyAge,
        'payload.bars[0]: bountyAge is present exactly when the bar is a Bounty',
      ],
    ],
  },
  SpecialActivated: {
    valid: [
      { blockId: 1, kind: 'spark', depth: 1, waveIndex: 1, byBlockId: null },
      { blockId: 6, kind: 'nova', depth: 2, waveIndex: 2, byBlockId: 2 },
    ],
    cases: [
      ['blockId 0', (p) => (p.blockId = 0), 'payload.blockId: expected positive integer'],
      ['unknown kind', (p) => (p.kind = 'laser'), 'payload.kind: expected a special kind'],
      ['depth 3', (p) => (p.depth = 3), 'payload.depth: expected 1 or 2'],
      ['waveIndex 0', (p) => (p.waveIndex = 0), 'payload.waveIndex: expected positive integer'],
      [
        'byBlockId at depth 1',
        (p) => (p.byBlockId = 2),
        'payload.byBlockId: null at depth 1, the crediting bar id at depth 2',
      ],
      [
        'null byBlockId at depth 2',
        (p) => (p.depth = 2),
        'payload.byBlockId: null at depth 1, the crediting bar id at depth 2',
      ],
      ['missing byBlockId', (p) => delete p.byBlockId, 'payload: missing field "byBlockId"'],
    ],
  },
  SpecialTargeted: {
    valid: [
      {
        blockId: 2,
        kind: 'beam',
        depth: 1,
        waveIndex: 1,
        area: {
          shape: 'beam',
          columns: [2, 3],
          rows: [0, 1, 2, 3, 4, 5, 6, 7, 8],
          fallback: null,
        },
        targetBarIds: [5, 6],
      },
      {
        blockId: 2,
        kind: 'beam',
        depth: 1,
        waveIndex: 1,
        area: { shape: 'beam', columns: [3], rows: [], fallback: null },
        targetBarIds: [],
      },
      {
        blockId: 2,
        kind: 'beam',
        depth: 1,
        waveIndex: 1,
        area: { shape: 'beam', columns: [3], rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], fallback: 7 },
        targetBarIds: [7],
      },
      {
        blockId: 2,
        kind: 'nova',
        depth: 2,
        waveIndex: 1,
        area: { shape: 'box', xFrom: 0, xTo: 3, yFrom: 8, yTo: 9 },
        targetBarIds: [7],
      },
      {
        blockId: 2,
        kind: 'comet',
        depth: 2,
        waveIndex: 1,
        area: { shape: 'row', row: null },
        targetBarIds: [],
      },
      {
        blockId: 2,
        kind: 'comet',
        depth: 1,
        waveIndex: 1,
        area: { shape: 'row', row: 4 },
        targetBarIds: [8],
      },
      {
        blockId: 2,
        kind: 'drill',
        depth: 1,
        waveIndex: 1,
        area: {
          shape: 'drill',
          columns: [4, 5],
          hits: [
            { column: 4, blockId: 9, row: 7 },
            { column: 5, blockId: null, row: null },
          ],
          fallback: null,
        },
        targetBarIds: [9],
      },
      {
        blockId: 2,
        kind: 'drill',
        depth: 1,
        waveIndex: 1,
        area: {
          shape: 'drill',
          columns: [4],
          hits: [{ column: 4, blockId: null, row: null }],
          fallback: 3,
        },
        targetBarIds: [3],
      },
      {
        blockId: 2,
        kind: 'prism',
        depth: 1,
        waveIndex: 1,
        area: { shape: 'style', styleId: 3, cap: 6 },
        targetBarIds: [5],
      },
      {
        blockId: 2,
        kind: 'prism',
        depth: 1,
        waveIndex: 1,
        area: { shape: 'style', styleId: null, cap: 4 },
        targetBarIds: [],
      },
    ],
    cases: [
      ['blockId 0', (p) => (p.blockId = 0), 'payload.blockId: expected positive integer'],
      ['bookkeeping kind', (p) => (p.kind = 'spark'), 'payload.kind: expected a removal kind'],
      ['magnet kind', (p) => (p.kind = 'magnet'), 'payload.kind: expected a removal kind'],
      ['unknown kind', (p) => (p.kind = 'laser'), 'payload.kind: expected a removal kind'],
      ['depth 0', (p) => (p.depth = 0), 'payload.depth: expected 1 or 2'],
      ['waveIndex 0', (p) => (p.waveIndex = 0), 'payload.waveIndex: expected positive integer'],
      ['area not an object', (p) => (p.area = []), 'payload.area: expected object'],
      [
        'area shape of another kind (§5)',
        (p) => (p.area = { shape: 'row', row: 3 }),
        'payload.area.shape: expected "beam" for beam',
      ],
      [
        'unknown area shape',
        (p) => (p.area.shape = 'cone'),
        'payload.area.shape: expected beam, box, row, drill or style',
      ],
      ['area extra field', (p) => (p.area.z = 1), 'payload.area: unexpected field "z"'],
      ['area missing field', (p) => delete p.area.rows, 'payload.area: missing field "rows"'],
      ...(
        [
          ['no columns', []],
          ['three columns', [2, 3, 4]],
          ['descending columns', [3, 2]],
          ['column 8', [8]],
        ] as const
      ).map(([name, columns]): Case => [
        `beam ${name}`,
        (p) => (p.area.columns = columns),
        'payload.area.columns: expected 1-2 strictly ascending columns',
      ]),
      ...(
        [
          ['row 9', [9]],
          ['descending rows', [8, 7]],
        ] as const
      ).map(([name, rows]): Case => [
        `beam ${name}`,
        (p) => (p.area.rows = rows),
        'payload.area.rows: expected strictly ascending rows in 0..8',
      ]),
      [
        'beam missing fallback',
        (p) => delete p.area.fallback,
        'payload.area: missing field "fallback"',
      ],
      ...([0, -1, 1.5, '7'] as const).map((fallback): Case => [
        `beam fallback ${String(fallback)}`,
        (p) => (p.area.fallback = fallback),
        'payload.area.fallback: expected a bar id or null',
      ]),
      ...([0, '3'] as const).map((fallback): Case => [
        `drill fallback ${String(fallback)}`,
        (p) => {
          p.kind = 'drill';
          p.area = {
            shape: 'drill',
            columns: [4],
            hits: [{ column: 4, blockId: null, row: null }],
            fallback,
          };
        },
        'payload.area.fallback: expected a bar id or null',
      ]),
      [
        'drill fallback beside a column hit',
        (p) => {
          p.kind = 'drill';
          p.area = {
            shape: 'drill',
            columns: [4],
            hits: [{ column: 4, blockId: 9, row: 7 }],
            fallback: 3,
          };
        },
        'payload.area.fallback: expected null when a column hits',
      ],
      ...(
        [
          ['xFrom -1', { xFrom: -1 }],
          ['xTo 8', { xTo: 8 }],
          ['yFrom -1', { yFrom: -1 }],
          ['yTo 10', { yTo: 10 }],
          ['xFrom > xTo', { xFrom: 4 }],
          ['yFrom > yTo', { yFrom: 9, yTo: 8 }],
        ] as const
      ).map(([name, patch]): Case => [
        `box ${name}`,
        (p) => {
          p.kind = 'nova';
          p.area = { shape: 'box', xFrom: 0, xTo: 3, yFrom: 7, yTo: 9, ...patch };
        },
        'payload.area: expected an in-board box with xFrom <= xTo and yFrom <= yTo',
      ]),
      ...([10, -1, 1.5, '3'] as const).map((row): Case => [
        `comet row ${String(row)}`,
        (p) => {
          p.kind = 'comet';
          p.area = { shape: 'row', row };
        },
        'payload.area.row: expected a row 0..9 or null',
      ]),
      ...(
        [
          ['five columns', { columns: [0, 1, 2, 3, 4], hits: [] }],
          ['no columns', { columns: [], hits: [] }],
        ] as const
      ).map(([name, patch]): Case => [
        `drill ${name}`,
        (p) => {
          p.kind = 'drill';
          p.area = { shape: 'drill', fallback: null, ...patch };
        },
        'payload.area.columns: expected 1-4 strictly ascending columns',
      ]),
      ...(
        [
          ['hits not an array', { 0: 1 }],
          ['missing hit', [{ column: 4, blockId: 9, row: 7 }]],
          [
            'hit for another column',
            [
              { column: 5, blockId: 9, row: 7 },
              { column: 4, blockId: null, row: null },
            ],
          ],
          ['hit not an object', [1, { column: 5, blockId: null, row: null }]],
          [
            'blockId without row',
            [
              { column: 4, blockId: 9, row: null },
              { column: 5, blockId: null, row: null },
            ],
          ],
          [
            'row without blockId',
            [
              { column: 4, blockId: null, row: 7 },
              { column: 5, blockId: null, row: null },
            ],
          ],
          [
            'row 10',
            [
              { column: 4, blockId: 9, row: 10 },
              { column: 5, blockId: null, row: null },
            ],
          ],
          [
            'blockId 0',
            [
              { column: 4, blockId: 0, row: 7 },
              { column: 5, blockId: null, row: null },
            ],
          ],
          [
            'extra hit field',
            [
              { column: 4, blockId: 9, row: 7, z: 1 },
              { column: 5, blockId: null, row: null },
            ],
          ],
        ] as const
      ).map(([name, hits]): Case => [
        `drill ${name}`,
        (p) => {
          p.kind = 'drill';
          p.area = { shape: 'drill', columns: [4, 5], hits, fallback: null };
        },
        'payload.area.hits: expected one {column, blockId, row} per column, blockId and row both null or both set',
      ]),
      ...(
        [
          ['cap 5', { styleId: 2, cap: 5 }],
          ['styleId -1', { styleId: -1, cap: 4 }],
          ['styleId text', { styleId: '2', cap: 4 }],
        ] as const
      ).map(([name, patch]): Case => [
        `prism ${name}`,
        (p) => {
          p.kind = 'prism';
          p.area = { shape: 'style', ...patch };
        },
        'payload.area: expected styleId (a non-negative integer or null) and cap 4 or 6',
      ]),
      [
        'targets out of order',
        (p) => (p.targetBarIds = [6, 5]),
        'payload.targetBarIds: expected strictly ascending positive integers',
      ],
    ],
  },
  BarsRemovedByEffect: {
    valid: [
      {
        depth: 1,
        waveIndex: 1,
        removals: [
          { blockId: 5, byBlockId: 2 },
          { blockId: 6, byBlockId: 2, special: 'nova' },
        ],
      },
    ],
    cases: [
      ['depth null', (p) => (p.depth = null), 'payload.depth: expected 1 or 2'],
      ['waveIndex 0', (p) => (p.waveIndex = 0), 'payload.waveIndex: expected positive integer'],
      ['empty removals', (p) => (p.removals = []), 'payload.removals: expected non-empty array'],
      [
        'removals not an array',
        (p) => (p.removals = {}),
        'payload.removals: expected non-empty array',
      ],
      ['removal not an object', (p) => (p.removals[0] = 1), 'payload.removals[0]: expected object'],
      [
        'byBlockId 0',
        (p) => (p.removals[0].byBlockId = 0),
        'payload.removals[0].byBlockId: expected positive integer',
      ],
      [
        'unknown special',
        (p) => (p.removals[1].special = 'laser'),
        'payload.removals[1].special: expected a special kind',
      ],
      ['extra field', (p) => (p.removals[0].x = 1), 'payload.removals[0]: unexpected field "x"'],
      [
        'out of id order',
        (p) => p.removals.reverse(),
        'payload.removals: blockIds must be strictly ascending positive integers',
      ],
    ],
  },
  BarsPulled: {
    valid: [
      {
        blockId: 3,
        depth: 1,
        waveIndex: 1,
        row: 7,
        anchorX: 3,
        moves: [
          { blockId: 9, fromX: 0, toX: 1 },
          { blockId: 10, fromX: 7, toX: 4 },
        ],
      },
    ],
    cases: [
      ['blockId 0', (p) => (p.blockId = 0), 'payload.blockId: expected positive integer'],
      ['depth 3', (p) => (p.depth = 3), 'payload.depth: expected 1 or 2'],
      ['waveIndex 0', (p) => (p.waveIndex = 0), 'payload.waveIndex: expected positive integer'],
      ['row 10', (p) => (p.row = 10), 'payload.row: expected integer 0..9'],
      ['anchorX 8', (p) => (p.anchorX = 8), 'payload.anchorX: expected integer 0..7'],
      ['no moves', (p) => (p.moves = []), 'payload.moves: expected non-empty array'],
      ['move not an object', (p) => (p.moves[0] = 1), 'payload.moves[0]: expected object'],
      [
        'move blockId 0',
        (p) => (p.moves[0].blockId = 0),
        'payload.moves[0].blockId: expected positive integer',
      ],
      [
        'move in place',
        (p) => (p.moves[0].toX = 0),
        'payload.moves[0]: fromX and toX must be different integers 0..7',
      ],
      [
        'move fromX -1',
        (p) => (p.moves[0].fromX = -1),
        'payload.moves[0]: fromX and toX must be different integers 0..7',
      ],
      [
        'move toX 8',
        (p) => (p.moves[0].toX = 8),
        'payload.moves[0]: fromX and toX must be different integers 0..7',
      ],
      ['move missing toX', (p) => delete p.moves[1].toX, 'payload.moves[1]: missing field "toX"'],
    ],
  },
  BonusAwarded: {
    valid: [
      { source: 'spark', blockId: 1, waveIndex: 1, basis: 1, points: 16 },
      { source: 'resonance', blockId: null, waveIndex: 2, basis: 3, points: 32 },
    ],
    cases: [
      [
        'unknown source',
        (p) => (p.source = 'magnet'),
        'payload.source: expected spark, surge, bounty or resonance',
      ],
      [
        'null blockId for spark',
        (p) => (p.blockId = null),
        'payload.blockId: null only for resonance',
      ],
      [
        'resonance with a blockId',
        (p) => (p.source = 'resonance'),
        'payload.blockId: null only for resonance',
      ],
      ['waveIndex 0', (p) => (p.waveIndex = 0), 'payload.waveIndex: expected positive integer'],
      ['basis -1', (p) => (p.basis = -1), 'payload.basis: expected non-negative integer'],
      ['points 12', (p) => (p.points = 12), 'payload.points: expected a positive multiple of 8'],
      ['points 0', (p) => (p.points = 0), 'payload.points: expected a positive multiple of 8'],
    ],
  },
  GuardianCharged: {
    valid: [{ blockId: 1, depth: 2, waveIndex: 1 }],
    cases: [
      ['blockId 0', (p) => (p.blockId = 0), 'payload.blockId: expected positive integer'],
      ['depth 0', (p) => (p.depth = 0), 'payload.depth: expected 1 or 2'],
      [
        'waveIndex null',
        (p) => (p.waveIndex = null),
        'payload.waveIndex: expected positive integer',
      ],
    ],
  },
  SpecialFizzled: {
    valid: [
      { blockId: 3, kind: 'comet', reason: 'NO_TARGET', depth: 1, waveIndex: 1 },
      { blockId: 7, kind: 'comet', reason: 'DEPTH_LIMIT', depth: 2, waveIndex: 1 },
      { blockId: 3, kind: 'surge', reason: 'CAP_REACHED', depth: 1, waveIndex: 2 },
      { blockId: 41, kind: 'spark', reason: 'GUARDIAN', depth: null, waveIndex: null },
    ],
    cases: [
      ['blockId 0', (p) => (p.blockId = 0), 'payload.blockId: expected positive integer'],
      ['unknown kind', (p) => (p.kind = 'laser'), 'payload.kind: expected a special kind'],
      [
        'unknown reason',
        (p) => (p.reason = 'TIMEOUT'),
        'payload.reason: expected NO_TARGET, DEPTH_LIMIT, CAP_REACHED, GUARDIAN or REVIVE',
      ],
      [
        'GUARDIAN with a depth',
        (p) => (p.reason = 'GUARDIAN'),
        'payload: depth and waveIndex are null for GUARDIAN',
      ],
      [
        'GUARDIAN with a waveIndex',
        (p) => Object.assign(p, { reason: 'GUARDIAN', depth: null }),
        'payload: depth and waveIndex are null for GUARDIAN',
      ],
      ['NO_TARGET with null depth', (p) => (p.depth = null), 'payload.depth: expected 1 or 2'],
      [
        'NO_TARGET with null waveIndex',
        (p) => (p.waveIndex = null),
        'payload.waveIndex: expected positive integer',
      ],
      [
        'DEPTH_LIMIT at depth 1',
        (p) => (p.reason = 'DEPTH_LIMIT'),
        'payload: DEPTH_LIMIT carries depth 2',
      ],
    ],
  },
  BountiesAged: {
    valid: [
      {
        bars: [
          { blockId: 4, fromAge: 0, toAge: 1 },
          { blockId: 7, fromAge: 7, toAge: 8 },
        ],
      },
    ],
    cases: [
      ['empty bars', (p) => (p.bars = []), 'payload.bars: expected non-empty array'],
      ['bars not an array', (p) => (p.bars = null), 'payload.bars: expected non-empty array'],
      ['bar not an object', (p) => (p.bars[0] = 1), 'payload.bars[0]: expected object'],
      [
        'skips an age',
        (p) => (p.bars[0].toAge = 2),
        'payload.bars[0]: toAge must equal fromAge + 1, at most 8',
      ],
      [
        'ages past 8',
        (p) => Object.assign(p.bars[1], { fromAge: 8, toAge: 9 }),
        'payload.bars[1]: toAge must equal fromAge + 1, at most 8',
      ],
      [
        'extra field',
        (p) => (p.bars[0].kind = 'bounty'),
        'payload.bars[0]: unexpected field "kind"',
      ],
      [
        'out of id order',
        (p) => p.bars.reverse(),
        'payload.bars: blockIds must be strictly ascending positive integers',
      ],
    ],
  },
  GuardianSpent: {
    valid: [{ removedBarIds: [40, 41] }],
    cases: [
      [
        'empty',
        (p) => (p.removedBarIds = []),
        'payload.removedBarIds: expected non-empty strictly ascending positive integers',
      ],
      [
        'out of order',
        (p) => p.removedBarIds.reverse(),
        'payload.removedBarIds: expected non-empty strictly ascending positive integers',
      ],
      ['extra field', (p) => (p.count = 2), 'payload: unexpected field "count"'],
    ],
  },
};

for (const [type, spec] of Object.entries(SPECS)) {
  describe(`${type} payload (CR-004 §8.1–8.2)`, () => {
    it.each(spec.valid.map((p, i) => [i, p] as const))('accepts valid payload %i', (_, p) => {
      expect(issues(validateEvent(ev(type, clone(p))))).toBe('');
    });
    it.each(spec.cases)('rejects %s', (_, mutate, expected) => {
      const p = clone(spec.valid[0]);
      mutate(p);
      expect(issues(validateEvent(ev(type, p)))).toContain(expected);
    });
  });
}
