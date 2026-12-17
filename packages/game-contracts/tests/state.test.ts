import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validateGameState, validateRowDefinition } from '../src/index';
import { gameOverState, readyState } from './helpers';

type Json = ReturnType<typeof JSON.parse>;

function issuesFor(state: Json): string[] {
  const result = validateGameState(state);
  return result.ok ? [] : [...result.issues];
}

describe('validateGameState: valid fixtures', () => {
  it('accepts the R12 READY board', () => {
    const result = validateGameState(readyState());
    expect(result).toEqual({ ok: true, value: readyState() });
  });

  it('accepts the GAME_OVER sample', () => {
    expect(validateGameState(gameOverState()).ok).toBe(true);
  });

  it('accepts a READY board with no bars (the deadlock state, ADR-0009)', () => {
    const s = readyState();
    s.bars = [];
    expect(issuesFor(s)).toEqual([]);
  });
});

describe('validateGameState: each rule is enforced', () => {
  const cases: [string, (s: Json) => void, string][] = [
    ['schemaVersion', (s) => (s.schemaVersion = 1), 'schemaVersion'],
    ['rulesVersion empty', (s) => (s.rulesVersion = ''), 'rulesVersion'],
    ['balanceVersion type', (s) => (s.balanceVersion = 2), 'balanceVersion'],
    ['runId charset', (s) => (s.runId = 'bad id!'), 'runId'],
    ['runId length', (s) => (s.runId = 'x'.repeat(65)), 'runId'],
    ['seed negative', (s) => (s.seed = -1), 'seed'],
    ['seed too large', (s) => (s.seed = 2 ** 32), 'seed'],
    ['prngState not object', (s) => (s.prngState = 1), 'prngState'],
    ['prngState algorithm', (s) => (s.prngState.algorithm = 'mt'), 'prngState.algorithm'],
    ['prngState words length', (s) => (s.prngState.words = [1, 2, 3]), 'prngState.words'],
    ['prngState words not array', (s) => (s.prngState.words = 'abcd'), 'prngState.words'],
    ['prngState word range', (s) => (s.prngState.words = [1, 2, 3, 2 ** 32]), 'prngState.words'],
    [
      'prngState extra field',
      (s) => (s.prngState.extra = 1),
      'prngState: unexpected field "extra"',
    ],
    ['phase', (s) => (s.phase = 'PLAYING'), 'phase'],
    ['turnNumber', (s) => (s.turnNumber = -1), 'turnNumber'],
    ['bars not array', (s) => (s.bars = {}), 'bars: expected array'],
    ['bar not object', (s) => (s.bars[0] = 5), 'bars[0]: expected object'],
    ['bar id', (s) => (s.bars[0].id = 0), 'bars[0].id'],
    ['bar x range', (s) => (s.bars[0].x = -1), 'bars[0].x'],
    ['bar y range', (s) => (s.bars[0].y = 10), 'bars[0].y'],
    ['bar length', (s) => (s.bars[0].length = 5), 'bars[0].length'],
    ['bar styleId', (s) => (s.bars[0].styleId = 1.5), 'bars[0].styleId'],
    ['bar past right edge', (s) => (s.bars[2].x = 7), 'bars[2]: extends past column 7'],
    ['bar extra field', (s) => (s.bars[0].color = 'red'), 'bars[0]: unexpected field "color"'],
    ['ids not ascending', (s) => (s.bars[1].id = 1), 'bars: ids must be strictly ascending'],
    ['id not below nextBarId', (s) => (s.nextBarId = 4), 'nextBarId'],
    ['overlap', (s) => (s.bars[3].y = 9), 'overlap'],
    ['score', (s) => (s.score = -5), 'score'],
    ['rowsClearedTotal', (s) => (s.rowsClearedTotal = 1.5), 'rowsClearedTotal'],
    ['level inconsistent', (s) => (s.rowsClearedTotal = 10), 'level'],
    ['nextBarId type', (s) => (s.nextBarId = '5'), 'nextBarId'],
    ['nextPreviewId', (s) => (s.nextPreviewId = 0), 'nextPreviewId'],
    ['READY with gameOverReason', (s) => (s.gameOverReason = 'TOP_ROW_OCCUPIED'), 'gameOverReason'],
    ['READY without nextRow', (s) => (s.nextRow = null), 'nextRow'],
    ['READY preview id not allocated', (s) => (s.nextPreviewId = 1), 'nextRow.previewId'],
    [
      'READY preview breaks the grammar',
      (s) => (s.nextRow.bars = []),
      'nextRow: must have 1-3 empty cells',
    ],
    ['READY full row', (s) => fillRow9(s), 'full row'],
    ['READY top row', (s) => s.bars.push(bar(5, 0, 0, 1)), 'top row'],
    ['READY unsupported bar', (s) => s.bars.push(bar(5, 5, 7, 1)), 'unsupported'],
    ['unexpected top-level field', (s) => (s.extra = true), 'state: unexpected field "extra"'],
    ['missing field', (s) => delete s.score, 'state: missing field "score"'],
  ];

  it.each(cases)('rejects %s', (_, mutate, expected) => {
    const s = readyState();
    mutate(s);
    expect(issuesFor(s).join('\n')).toContain(expected);
  });

  it('rejects a non-object', () => {
    expect(issuesFor(null)).toEqual(['state: expected object']);
    expect(issuesFor([])).toEqual(['state: expected object']);
  });

  it('enforces GAME_OVER rules', () => {
    const withRow = gameOverState();
    withRow.nextRow = readyState().nextRow;
    expect(issuesFor(withRow).join('\n')).toContain(
      'nextRow: must be null when phase is GAME_OVER',
    );

    const noReason = gameOverState();
    noReason.gameOverReason = null;
    expect(issuesFor(noReason).join('\n')).toContain('gameOverReason');

    const topEmpty = gameOverState();
    topEmpty.bars.pop();
    topEmpty.nextBarId = 49;
    expect(issuesFor(topEmpty).join('\n')).toContain('top row');
  });

  it('does not run board checks on a structurally invalid bar list', () => {
    const s = readyState();
    s.bars[0].x = 'zero';
    expect(issuesFor(s)).toEqual(['bars[0].x: expected integer 0..7']);
  });
});

describe('validateRowDefinition (incoming-row grammar, 02 R06 / 03 C)', () => {
  const row = () => readyState().nextRow;
  const rowIssues = (r: Json) => {
    const result = validateRowDefinition(r);
    return result.ok ? [] : [...result.issues];
  };

  it('accepts the sample preview', () => {
    expect(validateRowDefinition(row()).ok).toBe(true);
  });

  const cases: [string, (r: Json) => void, string][] = [
    ['previewId', (r) => (r.previewId = -1), 'row.previewId'],
    ['bars not array', (r) => (r.bars = null), 'row.bars: expected array'],
    ['segment not object', (r) => (r.bars[0] = 1), 'row.bars[0]: expected object'],
    ['segment x', (r) => (r.bars[0].x = 8), 'row.bars[0].x'],
    ['segment length', (r) => (r.bars[0].length = 0), 'row.bars[0].length'],
    ['segment styleId', (r) => (r.bars[0].styleId = -1), 'row.bars[0].styleId'],
    ['segment past edge', (r) => (r.bars[2].x = 7), 'row.bars[2]: extends past column 7'],
    ['segment extra field', (r) => (r.bars[0].id = 9), 'row.bars[0]: unexpected field "id"'],
    ['unsorted', (r) => r.bars.reverse(), 'sorted and non-overlapping'],
    ['overlap', (r) => (r.bars[1].x = 0), 'sorted and non-overlapping'],
    ['no empty cell', (r) => (r.bars = [seg(0, 2), seg(2, 2), seg(4, 4)]), '1-3 empty cells'],
    ['four empty cells', (r) => (r.bars = [seg(0, 2), seg(4, 2)]), '1-3 empty cells'],
    ['no short bar', (r) => (r.bars = [seg(0, 3), seg(4, 3)]), 'length 1 or 2'],
  ];
  it.each(cases)('rejects %s', (_, mutate, expected) => {
    const r = row();
    mutate(r);
    expect(rowIssues(r).join('\n')).toContain(expected);
  });

  it('rejects a non-object', () => {
    expect(rowIssues('row')).toEqual(['row: expected object']);
  });

  it('accepts every grammar-valid tiling and rejects every other one (property)', () => {
    const tiling = fc.array(fc.integer({ min: 0, max: 4 }), { maxLength: 8 }).map((parts) => {
      const bars: Json[] = [];
      let x = 0;
      for (const p of parts) {
        if (x + Math.max(p, 1) > 8) break;
        if (p === 0) x += 1;
        else {
          bars.push(seg(x, p));
          x += p;
        }
      }
      return bars;
    });
    fc.assert(
      fc.property(tiling, (bars) => {
        const used = bars.reduce((n: number, b: Json) => n + b.length, 0);
        const empty = 8 - used;
        const expected = empty >= 1 && empty <= 3 && bars.some((b: Json) => b.length <= 2);
        expect(validateRowDefinition({ previewId: 1, bars }).ok).toBe(expected);
      }),
    );
  });
});

function bar(id: number, x: number, y: number, length: number): Json {
  return { id, x, y, length, styleId: 0 };
}

function seg(x: number, length: number): Json {
  return { x, length, styleId: 0 };
}

/** Make row 9 full: A(0-1) B(2-3) C(6-7) plus a bar at 4-5. */
function fillRow9(s: Json): void {
  s.bars.push(bar(5, 4, 9, 2));
  s.nextBarId = 6;
}
