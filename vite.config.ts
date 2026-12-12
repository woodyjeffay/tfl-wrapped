import { defineConfig } from 'vitest/config';

// Relative base so the build works from any GitHub Pages path.
export default defineConfig({
  base: './',
  test: { include: ['tests/**/*.test.ts'] },
});
