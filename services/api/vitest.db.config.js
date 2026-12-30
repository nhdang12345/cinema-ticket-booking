import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/database/**/*.test.js'],
    fileParallelism: false,
    testTimeout: 10000,
    hookTimeout: 30000,
  },
});
