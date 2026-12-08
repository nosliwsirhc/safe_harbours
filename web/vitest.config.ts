// Unit tests for the pure modules in src/lib (no Cloudflare bindings needed).
// Run with `npm test`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'import/**/*.test.ts'],
    environment: 'node',
  },
});
