import type { Metadata } from 'next';
import { ExploreView } from '@/components/explore/ExploreView';
import { SearchResultsView } from '@/components/explore/SearchResultsView';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity, getMeta } from '@/lib/city';
import { PAGE_SIZE, parseExploreFilters } from '@/lib/explore';
import { param, type SearchParams } from '@/lib/params';
import { getSession } from '@/lib/session/server';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [query, { t }, city] = await Promise.all([searchParams, getI18n(), getCity()]);
  const q = param(query.q, 80);
  return {
    title: q ? t('explore.results', { query: q }) : t('explore.subtitle', { city: city.name }),
    alternates: { canonical: '/explore' },
    robots: q ? { index: false, follow: true } : undefined,
  };
}

export default async function ExplorePage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { locale }, session, city, { meta }] = await Promise.all([searchParams, getI18n(), getSession(), getCity(), getMeta()]);
  const q = param(query.q, 80);
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });

  if (q) {
    const results = await load(() => api.search.all({ q, city: city.slug, limit: 12 }));
    if (!results.ok) return <ErrorState offline={results.unavailable} action={<RetryButton />} />;
    return <SearchResultsView results={results.data} />;
  }

  const filters = parseExploreFilters(query, meta.categories.map((c) => c.id));
  const [events, hangouts] = await Promise.all([
    load(() => api.events.list({ city: city.slug, category: filters.category, when: filters.when, limit: PAGE_SIZE })),
    load(() => api.hangouts.list({ city: city.slug, category: filters.category, sort: filters.sort === 'going' ? 'going' : 'popular', limit: PAGE_SIZE })),
  ]);
  if (!events.ok && !hangouts.ok) return <ErrorState offline={events.unavailable} action={<RetryButton />} />;

  return (
    <ExploreView
      key={`${city.slug}:${filters.category ?? ''}:${filters.when ?? ''}:${filters.sort}`}
      filters={filters}
      events={events.ok ? events.data : null}
      hangouts={hangouts.ok ? hangouts.data : null}
    />
  );
}
