import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { cityLabel } from '@/features/discovery/content/names';
import { ExploreScreen } from '@/features/discovery/explore/ExploreScreen';
import { parseFilters, toEventQuery } from '@/features/discovery/filters';
import { searchHref } from '@/features/discovery/search/suggest';
import { EVENTS_PAGE_SIZE, eventsKey } from '@/features/discovery/shared/eventsKey';
import { MORE_PAGE, PHOTO_PAGE } from '@/features/discovery/shared/showcaseSizes';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity, getMeta } from '@/lib/city';
import { freshVariant } from '@/lib/fresh';
import { param, type SearchParams } from '@/lib/params';
import { getSession } from '@/lib/session/server';
import Loading from './loading';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [query, { t, locale }, city] = await Promise.all([searchParams, getI18n(), getCity()]);
  const filtered = Object.keys(query).length > 0;
  return {
    title: t('discovery.explore.subtitle', { city: cityLabel(city, locale) }),
    alternates: { canonical: '/explore' },
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

export default async function ExplorePage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { locale }, session, city, { meta }] = await Promise.all([searchParams, getI18n(), getSession(), getCity(), getMeta()]);
  const q = param(query.q, 80);
  if (q) redirect(searchHref(q));

  const filters = parseFilters(query, meta.categories.map((c) => c.id));
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
  const place = { city: city.slug, category: filters.category, sort: 'popular' as const };
  const [events, photos, more] = await Promise.all([
    load(() => api.events.list(toEventQuery(filters, { city: city.slug, timezone: city.timezone, limit: EVENTS_PAGE_SIZE }))),
    load(() => api.hangouts.list({ ...place, photo: true, limit: PHOTO_PAGE })),
    load(() => api.hangouts.list({ ...place, limit: MORE_PAGE })),
  ]);

  return (
    <Suspense fallback={<Loading />}>
      <ExploreScreen
        key={city.slug}
        city={city}
        visit={freshVariant()}
        initial={{ key: eventsKey(city.slug, filters), page: events.ok ? events.data : null }}
        places={{ category: filters.category, photos: photos.ok ? photos.data : null, more: more.ok ? more.data : null }}
      />
    </Suspense>
  );
}
