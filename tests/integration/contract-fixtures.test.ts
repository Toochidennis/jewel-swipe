import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTRACTS_VERSION, validateFixture } from '@prismline/game-contracts';
import r12 from '@prismline/game-contracts/fixtures/state.r12-ready.json' with { type: 'json' };

// Resolve the fixtures folder through the package's public `./fixtures/*` export.
const require = createRequire(import.meta.url);
const fixturesDir = dirname(
  require.resolve('@prismline/game-contracts/fixtures/state.r12-ready.json'),
);
const files = readdirSync(fixturesDir).filter((f) => f.endsWith('.json'));

describe('contract fixtures (every file, via the package subpath export)', () => {
  it('finds the fixtures folder through the package export', () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
    expect(r12.contractsVersion).toBe(CONTRACTS_VERSION);
  });

  it.each(files)('%s is a valid fixture whose fixtureId matches its file name', (file) => {
    const fixture = JSON.parse(readFileSync(join(fixturesDir, file), 'utf8'));
    const result = validateFixture(fixture);
    expect(result.ok ? [] : result.issues).toEqual([]);
    expect(`${fixture.fixtureId}.json`).toBe(file);
  });
});
