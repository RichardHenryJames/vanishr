import type { MetadataRoute } from 'next';
import { serverEnv } from '@/lib/env';

// The site URL is a run-time setting, so this must not be rendered at build time.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Personal pages, internal routes and filtered or searched views stay out; landing pages stay in. `/p/` invites stay
      // crawlable so that shared links still get previews (the page itself is noindex).
      disallow: ['/api/', '/activity', '/profile', '/settings', '/onboarding', '/sign-in', '/session/', '/offline', '/_design', '/explore?', '/search?', '/map?', '/calendar/', '/create', '/inbox', '/plans', '/admin', '/organizer'],
    },
    sitemap: `${serverEnv().siteUrl}/sitemap.xml`,
  };
}
