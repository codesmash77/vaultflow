import { defineConfig, configDefaults } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    // The node:test route harness needs two built app generations; the dedicated
    // immutable-force CI gate runs it after producing exact A/B artifacts.
    exclude: [...configDefaults.exclude, 'scripts/immutable-route.test.mjs'],
  },
});
