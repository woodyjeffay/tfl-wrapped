import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Relative base so the build works from any GitHub Pages path.
/**
 * Content security policy for the built site. GitHub Pages can't send headers, so it goes in a
 * meta tag. "connect-src 'none'" is the important line: the browser itself will refuse to send
 * anything anywhere, which backs up the promise that journey files never leave the device.
 * It is left out in development, where Vite's live reload needs a websocket.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // bars set their length with inline custom properties
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

export default defineConfig({
  base: './',
  plugins: [csp()],
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
});
