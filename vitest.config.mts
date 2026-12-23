import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.mts', 'tests/integration/**/*.test.mts'],
    environment: 'node',
    globals: false,
    isolate: true,
    clearMocks: true,
    restoreMocks: true,
    passWithNoTests: false,
    testTimeout: 5_000,
    hookTimeout: 5_000,
  },
});
