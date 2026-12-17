import r12Fixture from '../fixtures/state.r12-ready.json' with { type: 'json' };
import gameOverFixture from '../fixtures/state.game-over-sample.json' with { type: 'json' };
import transcriptFixture from '../fixtures/transcript.r12-sample.json' with { type: 'json' };

type Json = ReturnType<typeof JSON.parse>;

/** A deep, mutable copy of fixture data, for mutation tests. */
export const clone = <T>(value: T): Json => JSON.parse(JSON.stringify(value));

export const readyState = (): Json => clone(r12Fixture.data);
export const gameOverState = (): Json => clone(gameOverFixture.data);
export const r12Events = (): Json[] => clone(transcriptFixture.data.events);
