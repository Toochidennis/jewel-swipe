/**
 * CR-004 (contract 3.0.0): state invariants S-1..S-7, row S-3, NewRun.unlockBaseRows and the
 * special-block constants (§2.2, §2.3).
 */
import { describe, expect, it } from 'vitest';
import {
  bountyBonus,
  resonanceBonus,
  SPECIAL_KINDS,
  sparkBonus,
  specialClass,
  validateCommand,
  validateGameState,
  validateRowDefinition,
} from '../src/index';
import { gameOverState, readyState } from './helpers';

type Json = ReturnType<typeof JSON.parse>;
const issues = (r: { ok: boolean; issues?: readonly string[] }) =>
  (r.ok ? [] : [...(r.issues ?? [])]).join('\n');

describe('CR-004 constants (§2.2, §3.3)', () => {
  it('classifies every kind as bookkeeping, removal or magnet', () => {
    expect(Object.fromEntries(SPECIAL_KINDS.map((k) => [k, specialClass(k)]))).toEqual({
      spark: 'book',
      beam: 'removal',
      surge: 'book',
      nova: 'removal',
      comet: 'removal',
      drill: 'removal',
      bounty: 'book',
      prism: 'removal',
      magnet: 'magnet',
      guardian: 'book',
    });
  });

  it('spark pays 16 × min(k, 3)', () => {
    expect([1, 2, 3, 4, 9].map(sparkBonus)).toEqual([16, 32, 48, 48, 48]);
  });

  it('bounty pays 8 × (2 + age)', () => {
    expect([0, 1, 8].map(bountyBonus)).toEqual([16, 24, 80]);
  });

  it('resonance pays 16 × min(n − 1, 4)', () => {
    expect([2, 3, 4, 5, 6, 10].map(resonanceBonus)).toEqual([16, 32, 48, 64, 64, 64]);
  });
});

/** The R12 READY board with a Spark on bar 1 and an age-3 Bounty on bar 2. */
const specialState = (): Json => {
  const s = readyState();
  s.bars[0].special = 'spark';
  s.bars[1].special = 'bounty';
  s.bars[1].bountyAge = 3;
  return s;
};

describe('S-1..S-7: valid special states', () => {
  it('accepts specials on the board and one in the preview', () => {
    const s = specialState();
    s.nextRow.bars[1].special = 'beam';
    expect(issues(validateGameState(s))).toBe('');
  });

  it('accepts a banked Guardian charge with no Guardian anywhere (S-5)', () => {
    const s = specialState();
    s.guardianCharges = 1;
    expect(issues(validateGameState(s))).toBe('');
  });

  it('accepts one Guardian while no charge is banked (S-5)', () => {
    const s = specialState();
    s.bars[0].special = 'guardian';
    expect(issues(validateGameState(s))).toBe('');
  });

  it.each([0, 27])('accepts unlockBaseRows %i (S-7)', (n) => {
    const s = readyState();
    s.unlockBaseRows = n;
    expect(issues(validateGameState(s))).toBe('');
  });

  it('accepts a Bounty at age 0 and age 8 (S-2)', () => {
    for (const age of [0, 8]) {
      const s = specialState();
      s.bars[1].bountyAge = age;
      expect(issues(validateGameState(s))).toBe('');
    }
  });

  it('accepts three specials on a GAME_OVER board (S-4)', () => {
    const s = gameOverState();
    for (const b of s.bars.slice(0, 3)) b.special = 'spark';
    expect(issues(validateGameState(s))).toBe('');
  });
});

describe('S-1..S-7: each invariant is enforced', () => {
  const cases: [string, (s: Json) => void, string][] = [
    ['S-1 guardianCharges 2', (s) => (s.guardianCharges = 2), 'guardianCharges: expected 0 or 1'],
    [
      'S-1 guardianCharges missing',
      (s) => delete s.guardianCharges,
      'state: missing field "guardianCharges"',
    ],
    [
      'S-2 unknown kind',
      (s) => (s.bars[0].special = 'laser'),
      'bars[0].special: expected a special kind',
    ],
    [
      'S-2 non-string kind',
      (s) => (s.bars[0].special = 7),
      'bars[0].special: expected a special kind',
    ],
    [
      'S-2 bountyAge on a Spark',
      (s) => (s.bars[0].bountyAge = 0),
      'bars[0]: bountyAge is present exactly when the bar is a Bounty',
    ],
    [
      'S-2 bountyAge on a plain bar',
      (s) => (s.bars[2].bountyAge = 0),
      'bars[2]: bountyAge is present exactly when the bar is a Bounty',
    ],
    [
      'S-2 Bounty without bountyAge',
      (s) => delete s.bars[1].bountyAge,
      'bars[1]: bountyAge is present exactly when the bar is a Bounty',
    ],
    [
      'S-2 bountyAge 9',
      (s) => (s.bars[1].bountyAge = 9),
      'bars[1].bountyAge: expected integer 0..8',
    ],
    [
      'S-2 bountyAge -1',
      (s) => (s.bars[1].bountyAge = -1),
      'bars[1].bountyAge: expected integer 0..8',
    ],
    [
      'S-2 bountyAge 1.5',
      (s) => (s.bars[1].bountyAge = 1.5),
      'bars[1].bountyAge: expected integer 0..8',
    ],
    [
      'S-3 two specials in the preview',
      (s) => {
        s.bars = [];
        s.nextRow.bars[0].special = 'spark';
        s.nextRow.bars[1].special = 'beam';
      },
      'nextRow: at most one segment may carry a special',
    ],
    [
      'S-3 unknown preview kind',
      (s) => (s.nextRow.bars[0].special = 'laser'),
      'nextRow.bars[0].special: expected a special kind',
    ],
    [
      'S-3 bountyAge on a preview segment',
      (s) => {
        s.nextRow.bars[0].special = 'bounty';
        s.nextRow.bars[0].bountyAge = 0;
      },
      'nextRow.bars[0]: unexpected field "bountyAge"',
    ],
    [
      'S-4 four specials on board + preview',
      (s) => {
        s.bars[2].special = 'nova';
        s.nextRow.bars[0].special = 'comet';
      },
      'specials: at most 3 on the board and in the locked preview',
    ],
    [
      'S-4 four specials on the board',
      (s) => {
        s.bars[2].special = 'nova';
        s.bars[3].special = 'comet';
      },
      'specials: at most 3 on the board and in the locked preview',
    ],
    [
      'S-5 two Guardians',
      (s) => {
        s.bars[0].special = 'guardian';
        s.nextRow.bars[0].special = 'guardian';
      },
      'specials: at most one Guardian on the board and in the preview',
    ],
    [
      'S-5 Guardian on the board while charged',
      (s) => {
        s.guardianCharges = 1;
        s.bars[0].special = 'guardian';
      },
      'specials: no Guardian on the board or in the preview while a charge is banked',
    ],
    [
      'S-5 Guardian in the preview while charged',
      (s) => {
        s.guardianCharges = 1;
        s.nextRow.bars[0].special = 'guardian';
      },
      'specials: no Guardian on the board or in the preview while a charge is banked',
    ],
    [
      'S-7 unlockBaseRows 28',
      (s) => (s.unlockBaseRows = 28),
      'unlockBaseRows: expected integer 0..27',
    ],
    [
      'S-7 unlockBaseRows -1',
      (s) => (s.unlockBaseRows = -1),
      'unlockBaseRows: expected integer 0..27',
    ],
    [
      'S-7 unlockBaseRows 1.5',
      (s) => (s.unlockBaseRows = 1.5),
      'unlockBaseRows: expected integer 0..27',
    ],
    [
      'S-7 unlockBaseRows missing',
      (s) => delete s.unlockBaseRows,
      'state: missing field "unlockBaseRows"',
    ],
  ];
  it.each(cases)('rejects %s', (_, mutate, expected) => {
    const s = specialState();
    mutate(s);
    expect(issues(validateGameState(s))).toContain(expected);
  });

  it('S-4 GAME_OVER: four specials on the board fail', () => {
    const s = gameOverState();
    for (const b of s.bars.slice(0, 4)) b.special = 'spark';
    expect(issues(validateGameState(s))).toContain(
      'specials: at most 3 on the board and in the locked preview',
    );
  });
});

describe('S-3 on a standalone row definition', () => {
  const row = (): Json => ({
    previewId: 4,
    bars: [
      { x: 0, length: 2, styleId: 0, special: 'spark' },
      { x: 3, length: 4, styleId: 1 },
    ],
  });

  it('accepts one special segment', () => {
    expect(issues(validateRowDefinition(row()))).toBe('');
  });

  it('rejects two special segments', () => {
    const r = row();
    r.bars[1].special = 'magnet';
    expect(issues(validateRowDefinition(r))).toContain(
      'row: at most one segment may carry a special',
    );
  });
});

describe('NewRun.unlockBaseRows (§2.1, S-7)', () => {
  const newRun = (unlockBaseRows: unknown) => ({
    type: 'NewRun',
    runId: 'run-1',
    seed: 1,
    rulesVersion: '2.2',
    balanceVersion: '2.2',
    unlockBaseRows,
  });

  it.each([0, 13, 27])('accepts %i', (n) => {
    expect(issues(validateCommand(newRun(n)))).toBe('');
  });

  it.each([-1, 28, 1.5, '3', null])('rejects %s', (n) => {
    expect(issues(validateCommand(newRun(n)))).toContain(
      'command.unlockBaseRows: expected integer 0..27',
    );
  });
});
