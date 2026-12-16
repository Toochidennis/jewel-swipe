import { defineConfig } from 'vitest/config';
import coverageConfig from './.coverage-thresholds.json' with { type: 'json' };

// .coverage-thresholds.json is the single source of truth for coverage.
const { lines, branches, functions, statements } = coverageConfig.thresholds;

export default defineConfig({
  test: {
    include: [
      'packages/*/tests/**/*.test.ts',
      'tests/integration/**/*.test.ts',
      'apps/web/tests/**/*.test.ts',
    ],
    environment: 'node',
    // Seeded-generator tests are CPU-bound (≈1–4 s each under coverage on the dev laptop);
    // the 5 s default made them flaky when files run in parallel.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'apps/web/src/ads/**/*.ts'],
      reporter: ['text', 'json-summary'],
      thresholds: { lines, branches, functions, statements },
    },
  },
});
