import 'server-only';
import type { VenueDetail } from '@irl/shared';
import { cache } from 'react';
import { load, serverApi } from '@/lib/api/server';

/**
 * The API's own rule (the one its venue sitemap uses): a place page is indexed when it is real and worth a visit: it has events,
 * someone going, or is a notable place. Falls back to "events or people going" when the SEO endpoint cannot be reached.
 */
export const venueNoIndex = cache(async (venue: VenueDetail): Promise<boolean> => {
  if (venue.confidence === 'demo') return true;
  const seo = await load(() =>
    serverApi({ revalidate: 300 }).request<{ noIndex: boolean }>('GET', `/v1/seo/venue/${encodeURIComponent(venue.citySlug)}/${encodeURIComponent(venue.slug)}`, { auth: 'none' }),
  );
  return seo.ok ? seo.data.noIndex : venue.upcomingCount === 0 && venue.goingThisWeek === 0;
});
