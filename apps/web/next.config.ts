import type { NextConfig } from 'next';
import path from 'node:path';

// The repository root is the tracing root so the file: dependency on packages/shared is traced into the standalone output.
const repoRoot = path.join(process.cwd(), '..', '..');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(), payment=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  transpilePackages: ['@irl/shared'],
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    '/og/**': ['./src/fonts/og/**/*', './public/brand/logo/irl-around-horizontal-dark-bg.svg'],
    // The legal pages read their Markdown at request time.
    '/*': ['./src/content/legal/**/*.md'],
  },
  turbopack: { root: repoRoot },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  async headers() {
    const headers = [...securityHeaders];
    if (process.env.NODE_ENV === 'production') {
      headers.push({ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' });
    }
    return [
      { source: '/:path*', headers },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
