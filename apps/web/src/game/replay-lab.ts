import { createEngine, fixturePreviewSource } from '@prismline/game-engine';
import { validateFixture, type ReplayData } from '@prismline/game-contracts';
import { SAVE_KEY, type SaveStore } from './session';
import replay0 from '@prismline/game-contracts/fixtures/replay.cr004-beam-prism-cap6.json';
import replay1 from '@prismline/game-contracts/fixtures/replay.cr004-beam-spark.json';
import replay2 from '@prismline/game-contracts/fixtures/replay.cr004-beam.json';
import replay3 from '@prismline/game-contracts/fixtures/replay.cr004-bounty.json';
import replay4 from '@prismline/game-contracts/fixtures/replay.cr004-comet.json';
import replay5 from '@prismline/game-contracts/fixtures/replay.cr004-drill-cascade.json';
import replay6 from '@prismline/game-contracts/fixtures/replay.cr004-drill.json';
import replay7 from '@prismline/game-contracts/fixtures/replay.cr004-guardian-save-loss.json';
import replay8 from '@prismline/game-contracts/fixtures/replay.cr004-guardian.json';
import replay9 from '@prismline/game-contracts/fixtures/replay.cr004-magnet-wave2.json';
import replay10 from '@prismline/game-contracts/fixtures/replay.cr004-magnet.json';
import replay11 from '@prismline/game-contracts/fixtures/replay.cr004-nova-bounty.json';
import replay12 from '@prismline/game-contracts/fixtures/replay.cr004-nova-comet-depth-limit.json';
import replay13 from '@prismline/game-contracts/fixtures/replay.cr004-nova.json';
import replay14 from '@prismline/game-contracts/fixtures/replay.cr004-prism.json';
import replay15 from '@prismline/game-contracts/fixtures/replay.cr004-spark.json';
import replay16 from '@prismline/game-contracts/fixtures/replay.cr004-surge-cascade-resonance.json';
import replay17 from '@prismline/game-contracts/fixtures/replay.cr004-surge.json';
import replay18 from '@prismline/game-contracts/fixtures/replay.cr004-unlock-0.json';
import replay19 from '@prismline/game-contracts/fixtures/replay.cr004-unlock-27.json';
import replay20 from '@prismline/game-contracts/fixtures/replay.cr004-beam-fallback.json';
import replay21 from '@prismline/game-contracts/fixtures/replay.cr004-drill-bore-up.json';
import replay22 from '@prismline/game-contracts/fixtures/replay.cr004-drill-fallback.json';
const REPLAYS: Record<string, unknown> = {
  'beam-fallback': replay20,
  'drill-bore-up': replay21,
  'drill-fallback': replay22,
  'beam-prism-cap6': replay0,
  'beam-spark': replay1,
  beam: replay2,
  bounty: replay3,
  comet: replay4,
  'drill-cascade': replay5,
  drill: replay6,
  'guardian-save-loss': replay7,
  guardian: replay8,
  'magnet-wave2': replay9,
  magnet: replay10,
  'nova-bounty': replay11,
  'nova-comet-depth-limit': replay12,
  nova: replay13,
  prism: replay14,
  spark: replay15,
  'surge-cascade-resonance': replay16,
  surge: replay17,
  'unlock-0': replay18,
  'unlock-27': replay19,
};
/** Development-only fixture lab: the real engine, session, input and playback. */
export function prepareReplay(name: string | null, storage: SaveStore) {
  if (!name) return undefined;
  const parsed = validateFixture(REPLAYS[name]);
  if (!parsed.ok || parsed.value.kind !== 'replay') throw Error('Unknown or invalid replay');
  const data = parsed.value.data as ReplayData;
  const engine =
    data.previewSource === 'seeded'
      ? createEngine()
      : createEngine(fixturePreviewSource(data.previews, data.initialState?.nextPreviewId ?? 1));
  let initial = data.initialState;
  const first = data.steps[0];
  if (!initial && first?.command.type === 'NewRun') {
    const result = engine.newRun(first.command);
    if (result.status !== 'accepted') throw Error('Replay NewRun failed');
    initial = result.state;
  }
  if (!initial) throw Error('Replay has no initial state');
  storage.setItem(SAVE_KEY, JSON.stringify(initial));
  return { engine };
}
