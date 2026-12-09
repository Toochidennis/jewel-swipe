import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CONTRACTS_VERSION } from '@prismline/game-contracts';
import { ENGINE_NAME, getEngineInfo } from '../src/index';

describe('engine foundation', () => {
  it('reports its name and the contracts version it was built against', () => {
    expect(getEngineInfo()).toEqual({ name: ENGINE_NAME, contractsVersion: CONTRACTS_VERSION });
  });

  it('is deterministic across any number of calls (fast-check)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), (calls) => {
        const first = getEngineInfo();
        for (let i = 0; i < calls; i++) {
          expect(getEngineInfo()).toEqual(first);
        }
      }),
    );
  });
});
