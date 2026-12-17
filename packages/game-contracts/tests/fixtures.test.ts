import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  CONTRACTS_VERSION,
  validateFixture,
  validateGameState,
  validateTranscript,
} from '../src/index';
import advanceRow from '../fixtures/command.advance-row-sample.json' with { type: 'json' };
import newRun from '../fixtures/command.new-run-sample.json' with { type: 'json' };
import r12Command from '../fixtures/command.r12-slide-b.json' with { type: 'json' };
import gameOver from '../fixtures/state.game-over-sample.json' with { type: 'json' };
import r12State from '../fixtures/state.r12-ready.json' with { type: 'json' };
import r12Transcript from '../fixtures/transcript.r12-sample.json' with { type: 'json' };
import { clone } from './helpers';

type Json = ReturnType<typeof JSON.parse>;

const all = [r12State, gameOver, r12Command, newRun, advanceRow, r12Transcript];
const issues = (value: unknown) => {
  const result = validateFixture(value);
  return result.ok ? '' : result.issues.join('\n');
};

describe('contract fixtures', () => {
  it.each(all.map((f) => [f.fixtureId, f]))('%s is a valid fixture', (_, fixture) => {
    expect(issues(fixture)).toBe('');
  });

  it('fixture ids are unique', () => {
    expect(new Set(all.map((f) => f.fixtureId)).size).toBe(all.length);
  });

  it('serializes deterministically (canonical JSON is stable across copies)', () => {
    for (const fixture of all) expect(canonicalJson(clone(fixture))).toBe(canonicalJson(fixture));
  });

  it('the R12 command targets the R12 state (run, turn and bar B)', () => {
    const state = r12State.data;
    const command = r12Command.data;
    expect(command.runId).toBe(state.runId);
    expect(command.expectedTurn).toBe(state.turnNumber);
    const b = state.bars.find((bar) => bar.id === command.blockId);
    expect(b).toEqual({ id: 2, x: 2, y: 9, length: 2, styleId: 1 });
  });

  it('the R12 transcript is a valid accepted-turn transcript for turn 1', () => {
    expect(validateTranscript(r12Transcript.data.events).ok).toBe(true);
    expect(r12Transcript.data.events[0]?.turn).toBe(r12State.data.turnNumber + 1);
  });

  it('carries the current contracts version', () => {
    for (const fixture of all) expect(fixture.contractsVersion).toBe(CONTRACTS_VERSION);
  });
});

describe('validateFixture rejects malformed fixtures', () => {
  const cases: [string, (f: Json) => Json, string][] = [
    ['non-object', () => 'x', 'fixture: expected object'],
    ['fixtureId', (f) => ((f.fixtureId = ''), f), 'fixture.fixtureId'],
    ['contractsVersion', (f) => ((f.contractsVersion = '9.9.9'), f), 'fixture.contractsVersion'],
    ['kind', (f) => ((f.kind = 'video'), f), 'fixture.kind'],
    ['normative', (f) => ((f.normative = 'yes'), f), 'fixture.normative'],
    ['specRefs empty', (f) => ((f.specRefs = []), f), 'fixture.specRefs'],
    ['specRefs type', (f) => ((f.specRefs = [1]), f), 'fixture.specRefs'],
    ['description', (f) => ((f.description = ''), f), 'fixture.description'],
    ['notes', (f) => ((f.notes = 3), f), 'fixture.notes'],
    ['extra field', (f) => ((f.author = 'me'), f), 'fixture: unexpected field "author"'],
    ['state data', (f) => ((f.data.turnNumber = -1), f), 'fixture.data: turnNumber'],
  ];
  it.each(cases)('rejects %s', (_, mutate, expected) => {
    expect(issues(mutate(clone(r12State)))).toContain(expected);
  });

  it('validates command and transcript data by kind', () => {
    const badCommand = clone(r12Command);
    badCommand.data.targetX = 'four';
    expect(issues(badCommand)).toContain('fixture.data: command.targetX');

    const badTranscript = clone(r12Transcript);
    badTranscript.data.events.pop();
    expect(issues(badTranscript)).toContain('fixture.data: must end with GameEnded');

    const wrapper = clone(r12Transcript);
    wrapper.data = { events: wrapper.data.events, extra: 1 };
    expect(issues(wrapper)).toContain('fixture.data: unexpected field "extra"');

    const notObject = clone(r12Transcript);
    notObject.data = [];
    expect(issues(notObject)).toContain('fixture.data: expected object');
  });

  it('a state fixture must hold a valid state', () => {
    expect(validateGameState(r12State.data).ok).toBe(true);
  });
});
