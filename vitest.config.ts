import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    // Tool logic is pure, so plain Node is the default. A test that needs a DOM
    // can opt in per file with a `// @vitest-environment jsdom` first line.
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.mjs'],
    passWithNoTests: false,
    testTimeout: 15_000,
  },
});
