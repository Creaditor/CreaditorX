import { getEmbedAllowedOrigins } from './embed-config';

export function applySecurityHeaders(headers: Headers) {
  // only our own pages and the configured partner sites may frame CreaditorX
  const frameAncestors = ["'self'", ...getEmbedAllowedOrigins()].join(' ');

  headers.set('Content-Security-Policy', `frame-ancestors ${frameAncestors}`);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  /**
   * Required by the in-browser WebContainer runtime (SharedArrayBuffer).
   * Remove once the runtime moves to our own server-side sandbox.
   */
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
}
