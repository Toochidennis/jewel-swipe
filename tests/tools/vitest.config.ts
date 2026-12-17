import { defineConfig } from 'vitest/config';

// Tools (golden replay writer, seed simulation): run explicitly, never by `npm test`.
export default defineConfig({
  test: {
    include: ['tests/tools/**/*.task.ts'],
    environment: 'node',
    testTimeout: 0,
  },
});
