import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60000,
    // One file at a time: some tests measure milliseconds.
    fileParallelism: false,
  },
});
