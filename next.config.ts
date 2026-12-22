import type { NextConfig } from 'next';

/**
 * N2 shell: match apps/web runtime expectations.
 * cacheComponents / partialPrefetching stay off until layouts are adapted for
 * Next 16 prerender rules (root layout uses cookies()/headers() for locale).
 */
const nextConfig: NextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  async redirects() {
    return [
      {
        source: '/library',
        destination: '/',
        permanent: true,
      },
      {
        source: '/library/tags',
        destination: '/tags',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          // Restrictive directives that do not interfere with Next inline scripts/styles.
          // A full nonce-based script-src CSP requires proxy.ts + dynamic rendering (follow-up).
          { key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'" },
        ],
      },
      {
        source: '/admin/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
    ];
  },
  /**
   * Cheerio → encoding-sniffer expects iconv-lite at bundle time.
   * Azure Speech SDK is Node/WebSocket native — keep it external for App Routes.
   */
  serverExternalPackages: ['iconv-lite', 'microsoft-cognitiveservices-speech-sdk'],
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
