import { defineConfig } from 'vitest/config';
import coverageConfig from './.coverage-thresholds.json' with { type: 'json' };

// .coverage-thresholds.json is the single source of truth for coverage.
const { lines, branches, functions, statements } = coverageConfig.thresholds;

export default defineConfig({
  test: {
    include: ['packages/*/tests/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      reporter: ['text', 'json-summary'],
      thresholds: { lines, branches, functions, statements },
    },
  },
});
