import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Vercel sets this while it builds. Only there does the page count visits. */
const ON_VERCEL = Boolean(process.env.VERCEL);

/**
 * Content security policy for the built site. GitHub Pages can't send headers, so it goes in a
 * meta tag. connect-src is the important line. On GitHub Pages it is 'none', so the browser itself
 * will refuse to send anything anywhere. On Vercel it is 'self', which lets Web Analytics report a
 * page view to the site's own address and still blocks every other destination.
 * It is left out in development, where Vite's live reload needs a websocket.
 */
const policy = (connect: "'none'" | "'self'") => [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'", // bars set their length from script, which needs no inline-style allowance
  "font-src 'self'",
  "img-src 'self' data: blob:",
  `connect-src ${connect}`,
  "form-action 'none'",
  "base-uri 'none'",
];

/** The Vercel policy as a response header. See vercel.json. */
export const CSP_HEADER = [...policy("'self'"), "frame-ancestors 'none'"].join('; ');
export const cspMeta = (onVercel: boolean) => policy(onVercel ? "'self'" : "'none'").join('; ');

const csp = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${cspMeta(ON_VERCEL)}" />`),
});

/** Vercel Web Analytics. Vercel serves this script itself, so it exists only on that host. */
const analytics = (): Plugin => ({
  name: 'vercel-analytics',
  apply: 'build',
  transformIndexHtml: () => (ON_VERCEL ? [{ tag: 'script', attrs: { defer: true, src: '/_vercel/insights/script.js' }, injectTo: 'head' }] : []),
});

export default defineConfig({
  // Relative base so the build works from any GitHub Pages path.
  base: './',
  plugins: [csp(), analytics()],
  // The one large chunk is TfL's passenger figures, which load only once results are asked for.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/**/*.test.ts'] },
});
