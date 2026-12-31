import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    include: ['tests/**/*.test.ts'],
    // Run the source as plain modules, like a browser does. The default wraps every call between files, which distorts timings.
    experimental: { viteModuleRunner: false },
    testTimeout: 60000,
    // One file at a time: some tests measure milliseconds.
    fileParallelism: false,
  },
});
