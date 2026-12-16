/**
 * Golden replays (spec 08 `test:replay`; 02 R10; 11 RNG-03).
 * Every `replay.*.json` fixture is replayed through the engine and must reproduce each
 * step's status, events and state checksum, and the final state, byte for byte (canonical
 * JSON). Each replay runs twice: straight through, and with the state saved (snapshot →
 * JSON text) and restored by a fresh engine before every step (07 Gate 3 "exact seed +
 * commands match after serialize/deserialize").
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  stateChecksum,
  validateFixture,
  type ContractFixture,
  type GameState,
  type ReplayData,
} from '@prismline/game-contracts';
import { createEngine, fixturePreviewSource, type Engine } from '@prismline/game-engine';

const require = createRequire(import.meta.url);
const dir = dirname(require.resolve('@prismline/game-contracts/fixtures/state.r12-ready.json'));
const replays = readdirSync(dir).filter((f) => f.startsWith('replay.') && f.endsWith('.json'));

const engineFor = (data: ReplayData): Engine =>
  data.previewSource === 'seeded'
    ? createEngine()
    : createEngine(fixturePreviewSource(data.previews, data.initialState?.nextPreviewId ?? 1));

function replay(data: ReplayData, saveAndRestore: boolean): void {
  let state: GameState | null = data.initialState;
  for (const step of data.steps) {
    if (saveAndRestore && state !== null) {
      const saved = JSON.stringify(createEngine().getStateSnapshot(state));
      const restored = engineFor(data).restoreRun(JSON.parse(saved));
      if (restored.status !== 'ok') throw new Error(`restore failed: ${restored.reason}`);
      state = restored.state;
    }
    const engine = engineFor(data);
    const command = step.command;
    const result =
      command.type === 'NewRun'
        ? engine.newRun(command)
        : command.type === 'SubmitMove'
          ? engine.submitMove(state as GameState, command)
          : command.type === 'Revive'
            ? engine.revive(state as GameState, command)
            : engine.advanceRow(state as GameState, command);
    expect(canonicalJson({ status: result.status, events: result.events })).toBe(
      canonicalJson({ status: step.status, events: step.events }),
    );
    state = result.state as GameState;
    expect(stateChecksum(state)).toBe(step.stateChecksum);
  }
  expect(canonicalJson(state)).toBe(canonicalJson(data.finalState));
}

describe('golden replays', () => {
  it('there is a golden replay for each Gate 2 scenario, the Gate 3 seeded runs and CR-004 §11.3', () => {
    expect(replays.sort()).toEqual([
      'replay.advance-ins05.json',
      'replay.cascade-clr04-ins02.json',
      // CR-004 §11.3: ten types, eight combos, two unlock runs; plus the Drill bore-up (ADR-0021)
      // and Beam/Drill fallback (ADR-0023) amendments.
      'replay.cr004-beam-fallback.json',
      'replay.cr004-beam-prism-cap6.json',
      'replay.cr004-beam-spark.json',
      'replay.cr004-beam.json',
      'replay.cr004-bounty.json',
      'replay.cr004-comet.json',
      'replay.cr004-drill-bore-up.json',
      'replay.cr004-drill-cascade.json',
      'replay.cr004-drill-fallback.json',
      'replay.cr004-drill.json',
      'replay.cr004-guardian-save-loss.json',
      'replay.cr004-guardian.json',
      'replay.cr004-magnet-wave2.json',
      'replay.cr004-magnet.json',
      'replay.cr004-nova-bounty.json',
      'replay.cr004-nova-comet-depth-limit.json',
      'replay.cr004-nova.json',
      'replay.cr004-prism.json',
      'replay.cr004-spark.json',
      'replay.cr004-surge-cascade-resonance.json',
      'replay.cr004-surge.json',
      'replay.cr004-unlock-0.json',
      'replay.cr004-unlock-27.json',
      'replay.game-over-ins04.json',
      'replay.r12-clr02.json',
      'replay.seeded-s1-start.json',
      'replay.seeded-s3-game-over.json',
      'replay.top-contact-ins03.json',
    ]);
  });

  const load = (file: string): ReplayData => {
    const fixture = JSON.parse(readFileSync(join(dir, file), 'utf8')) as ContractFixture;
    expect(validateFixture(fixture)).toMatchObject({ ok: true });
    return fixture.data as ReplayData;
  };

  it.each(replays)('%s replays byte for byte', (file) => {
    replay(load(file), false);
  });

  it.each(replays)('%s replays byte for byte with a save and restore before every step', (file) => {
    replay(load(file), true);
  });
});
