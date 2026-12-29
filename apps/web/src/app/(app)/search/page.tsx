import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { SearchScreen } from '@/features/discovery/search/SearchScreen';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity } from '@/lib/city';
import { param, type SearchParams } from '@/lib/params';
import { getSession } from '@/lib/session/server';
import Loading from './loading';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [query, { t }] = await Promise.all([searchParams, getI18n()]);
  const q = param(query.q, 80);
  return {
    title: q ? t('discovery.search.resultsTitle', { query: q }) : t('discovery.search.title'),
    alternates: { canonical: '/search' },
    // Result pages are personal and endless; only the plain search page is worth indexing.
    robots: q ? { index: false, follow: true } : undefined,
  };
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { locale }, session, city] = await Promise.all([searchParams, getI18n(), getSession(), getCity()]);
  const q = param(query.q, 80);
  let results = null;
  if (q) {
    const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 30 });
    const loaded = await load(() => api.search.all({ q, city: city.slug, limit: 12 }));
    if (!loaded.ok) return <ErrorState offline={loaded.unavailable} action={<RetryButton />} />;
    results = loaded.data;
  }
  return (
    <Suspense fallback={<Loading />}>
      <SearchScreen key={`${city.slug}:${q ?? ''}`} city={city} query={q ?? ''} results={results} />
    </Suspense>
  );
}
