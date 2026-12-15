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
  "style-src 'self'", // bars set their length from script, which needs no inline-style allowance
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
];

/** The same policy as a response header, for hosts that can send one. See vercel.json. */
export const CSP_HEADER = [...CSP, "frame-ancestors 'none'"].join('; ');
const CSP_META = CSP.join('; ');

const csp = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP_META}" />`),
});

export default defineConfig({
  base: './',
  plugins: [csp()],
  // The one large chunk is TfL's passenger figures, which load only once results are asked for.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/**/*.test.ts'] },
});
