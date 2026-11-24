/**
 * Golden replays (spec 08 `test:replay`; 02 R10; 11 RNG-03 at the physics level).
 * Every `replay.*.json` fixture is replayed through the engine and must reproduce each
 * step's status and transcript and the final state byte for byte (canonical JSON).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  validateFixture,
  type ContractFixture,
  type GameState,
  type ReplayData,
} from '@prismline/game-contracts';
import { createEngine, fixturePreviewSource } from '@prismline/game-engine';

const require = createRequire(import.meta.url);
const dir = dirname(require.resolve('@prismline/game-contracts/fixtures/state.r12-ready.json'));
const replays = readdirSync(dir).filter((f) => f.startsWith('replay.') && f.endsWith('.json'));

describe('golden replays', () => {
  it('there is a golden replay for each Gate 2 scenario', () => {
    expect(replays.sort()).toEqual([
      'replay.advance-ins05.json',
      'replay.cascade-clr04-ins02.json',
      'replay.game-over-ins04.json',
      'replay.r12-clr02.json',
      'replay.top-contact-ins03.json',
    ]);
  });

  it.each(replays)('%s replays byte for byte', (file) => {
    const fixture = JSON.parse(readFileSync(join(dir, file), 'utf8')) as ContractFixture;
    expect(validateFixture(fixture)).toMatchObject({ ok: true });
    const data = fixture.data as ReplayData;
    const engine = createEngine(
      fixturePreviewSource(data.previews, data.initialState.nextPreviewId),
    );
    let state: GameState = data.initialState;
    for (const step of data.steps) {
      const result =
        step.command.type === 'SubmitMove'
          ? engine.submitMove(state, step.command)
          : engine.advanceRow(state, step.command as never);
      expect(canonicalJson({ status: result.status, events: result.events })).toBe(
        canonicalJson({ status: step.status, events: step.events }),
      );
      state = result.state;
    }
    expect(canonicalJson(state)).toBe(canonicalJson(data.finalState));
  });
});
