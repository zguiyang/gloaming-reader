import type { NextConfig } from 'next';

/**
 * N2 shell: match apps/web runtime expectations.
 * cacheComponents / partialPrefetching stay off until layouts are adapted for
 * Next 16 prerender rules (root layout uses cookies()/headers() for locale).
 */
const nextConfig: NextConfig = {
  reactCompiler: true,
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
