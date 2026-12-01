import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Integration tests share one database and truncate it in beforeEach,
    // so test files must never run in parallel.
    fileParallelism: false,
    hookTimeout: 15000,
    testTimeout: 15000,
  },
});
