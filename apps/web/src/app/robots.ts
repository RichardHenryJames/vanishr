import type { MetadataRoute } from 'next';
import { serverEnv } from '@/lib/env';

// The site URL is a run-time setting, so this must not be rendered at build time.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/activity', '/profile', '/settings', '/onboarding', '/sign-in', '/session/', '/offline', '/_design', '/explore?'],
    },
    sitemap: `${serverEnv().siteUrl}/sitemap.xml`,
  };
}
