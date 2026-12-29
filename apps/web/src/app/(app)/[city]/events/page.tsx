import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JsonLd } from '@/components/ui/JsonLd';
import { requirePageCity } from '@/features/discovery/city';
import { cityLabel } from '@/features/discovery/content/names';
import { filtersHref, parseFilters, toEventQuery, type DiscoveryFilters } from '@/features/discovery/filters';
import { CityEventsScreen } from '@/features/discovery/landing/CityEventsScreen';
import { eventsTitle } from '@/features/discovery/landing/title';
import { itemListLd } from '@/features/discovery/seo';
import { CityRoute } from '@/features/discovery/shared/CityRoute';
import { ComingSoon } from '@/features/discovery/shared/ComingSoon';
import { eventsKey, EVENTS_PAGE_SIZE } from '@/features/discovery/shared/EventResults';
import { SiteFooter } from '@/features/discovery/shared/SiteFooter';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import type { SearchParams } from '@/lib/params';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';
import Loading from './loading';

type Params = Promise<{ city: string }>;

/** The unfiltered list and the "when" views are landing pages; other combinations are not indexed. */
function canonicalFor(city: string, filters: DiscoveryFilters): { path: string; indexable: boolean } {
  const path = `/${city}/events`;
  if (filters.category && Object.keys(filters).length === 1) return { path: `/${city}/events/c/${filters.category}`, indexable: false };
  if (filters.when && Object.keys(filters).length === 1) return { path: filtersHref(path, filters), indexable: true };
  return { path, indexable: Object.keys(filters).length === 0 };
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: SearchParams }): Promise<Metadata> {
  const { city: slug } = await params;
  const [{ city, meta }, query, { t, locale }] = await Promise.all([requirePageCity(slug), searchParams, getI18n()]);
  const filters = parseFilters(query, meta.categories.map((c) => c.id));
  const name = cityLabel(city, locale);
  const category = meta.categories.find((c) => c.id === filters.category);
  const title = eventsTitle(filters, name, category?.names[locale] ?? null, t);
  const { path, indexable } = canonicalFor(city.slug, filters);
  const description = t('discovery.events.metaDescription', { city: name });
  let empty = false;
  if (indexable && city.status === 'live') {
    const first = await load(() => serverApi({ revalidate: 60 }).events.list(toEventQuery(filters, { city: city.slug, timezone: city.timezone, limit: 1 })));
    empty = first.ok && first.data.items.length === 0;
  }
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: !indexable || empty || city.status !== 'live' ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: path },
  };
}

export default async function CityEventsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { city: slug } = await params;
  const [{ city, meta }, query, { t, locale }, session] = await Promise.all([requirePageCity(slug), searchParams, getI18n(), getSession()]);
  if (city.status !== 'live') return <ComingSoon city={city} />;

  const filters = parseFilters(query, meta.categories.map((c) => c.id));
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
  const first = await load(() => api.events.list(toEventQuery(filters, { city: city.slug, timezone: city.timezone, limit: EVENTS_PAGE_SIZE })));
  const name = cityLabel(city, locale);
  const title = eventsTitle(filters, name, meta.categories.find((c) => c.id === filters.category)?.names[locale] ?? null, t);
  const site = serverEnv().siteUrl;
  const breadcrumbs = [
    { name: t('nav.home'), path: '/' },
    { name, path: `/${city.slug}` },
    { name: t('discovery.footer.events'), path: `/${city.slug}/events` },
  ];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(site, breadcrumbs),
          itemListLd(site, title, (first.ok ? first.data.items : []).filter((e) => e.confidence === 'confirmed').map((e) => ({ name: e.title, path: `/${e.citySlug}/events/${e.slug}` }))),
        ]}
      />
      <CityRoute slug={city.slug} pathFor={filtersHref('/{city}/events', filters)} />
      <Suspense fallback={<Loading />}>
        <CityEventsScreen key={city.slug} city={city} initial={{ key: eventsKey(city.slug, filters), page: first.ok ? first.data : null }} breadcrumbs={breadcrumbs} />
      </Suspense>
      <SiteFooter className="mt-12" />
    </>
  );
}
