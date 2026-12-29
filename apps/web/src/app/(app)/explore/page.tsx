import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { cityLabel } from '@/features/discovery/content/names';
import { ExploreScreen } from '@/features/discovery/explore/ExploreScreen';
import { parseFilters, toEventQuery } from '@/features/discovery/filters';
import { searchHref } from '@/features/discovery/search/suggest';
import { eventsKey, EVENTS_PAGE_SIZE } from '@/features/discovery/shared/EventResults';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity, getMeta } from '@/lib/city';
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
  const events = await load(() => api.events.list(toEventQuery(filters, { city: city.slug, timezone: city.timezone, limit: EVENTS_PAGE_SIZE })));

  return (
    <Suspense fallback={<Loading />}>
      <ExploreScreen key={city.slug} city={city} initial={{ key: eventsKey(city.slug, filters), page: events.ok ? events.data : null }} />
    </Suspense>
  );
}
