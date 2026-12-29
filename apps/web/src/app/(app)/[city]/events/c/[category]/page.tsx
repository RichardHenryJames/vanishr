import type { City } from '@irl/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { requirePageCity } from '@/features/discovery/city';
import { categoryIntro, categoryTitle } from '@/features/discovery/content/landing';
import { cityLabel } from '@/features/discovery/content/names';
import { toEventQuery } from '@/features/discovery/filters';
import { CategoryScreen } from '@/features/discovery/landing/CategoryScreen';
import { itemListLd } from '@/features/discovery/seo';
import { CityRoute } from '@/features/discovery/shared/CityRoute';
import { ComingSoon } from '@/features/discovery/shared/ComingSoon';
import { eventsKey, EVENTS_PAGE_SIZE } from '@/features/discovery/shared/EventResults';
import { SiteFooter } from '@/features/discovery/shared/SiteFooter';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';
import Loading from '../../loading';

type Params = Promise<{ city: string; category: string }>;

const dataFor = cache(async (city: City, category: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 120 });
  return Promise.all([
    load(() => api.events.list(toEventQuery({ category }, { city: city.slug, timezone: city.timezone, limit: EVENTS_PAGE_SIZE }))),
    load(() => api.hangouts.list({ city: city.slug, category, limit: 8 })),
  ]);
});

/** Fewer than four places and no events is a thin page: it stays reachable but is not indexed. */
const isThin = (events: number, places: number) => events === 0 && places < 4;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city: slug, category: id } = await params;
  const [{ city, meta }, { t, locale }] = await Promise.all([requirePageCity(slug), getI18n()]);
  const category = meta.categories.find((c) => c.id === id);
  if (!category) return { robots: { index: false } };
  const name = cityLabel(city, locale);
  const title = t('discovery.events.categoryTitle', { category: categoryTitle(category.id, locale, category.names[locale]), city: name });
  const description = categoryIntro(category.id, locale, name, category.names[locale]);
  const path = `/${city.slug}/events/c/${category.id}`;
  let thin = city.status !== 'live';
  if (!thin) {
    const [events, places] = await dataFor(city, category.id);
    thin = events.ok && places.ok && isThin(events.data.items.length, places.data.items.length);
  }
  return { title, description, alternates: { canonical: path }, robots: thin ? { index: false, follow: true } : undefined, openGraph: { title, description, url: path } };
}

export default async function CategoryPage({ params }: { params: Params }) {
  const { city: slug, category: id } = await params;
  const [{ city, meta }, { t, locale }] = await Promise.all([requirePageCity(slug), getI18n()]);
  const category = meta.categories.find((c) => c.id === id);
  if (!category) {
    // Without reference data (API down) a real category cannot be told from a wrong one.
    if (meta.categories.length === 0) return <ErrorState offline action={<RetryButton />} />;
    notFound();
  }
  if (city.status !== 'live') return <ComingSoon city={city} />;

  const [events, places] = await dataFor(city, category.id);
  if (!events.ok && !places.ok) return <ErrorState offline={events.unavailable} action={<RetryButton />} />;
  const name = cityLabel(city, locale);
  const title = t('discovery.events.categoryTitle', { category: categoryTitle(category.id, locale, category.names[locale]), city: name });
  const breadcrumbs = [
    { name: t('nav.home'), path: '/' },
    { name, path: `/${city.slug}` },
    { name: category.names[locale], path: `/${city.slug}/events/c/${category.id}` },
  ];
  const site = serverEnv().siteUrl;

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(site, breadcrumbs),
          itemListLd(site, title, (events.ok ? events.data.items : []).filter((e) => e.confidence === 'confirmed').map((e) => ({ name: e.title, path: `/${e.citySlug}/events/${e.slug}` }))),
        ]}
      />
      <CityRoute slug={city.slug} pathFor={`/{city}/events/c/${category.id}`} />
      <Suspense fallback={<Loading />}>
        <CategoryScreen
          key={`${city.slug}:${category.id}`}
          city={city}
          categoryId={category.id}
          initial={{ key: eventsKey(city.slug, { category: category.id }), page: events.ok ? events.data : null }}
          places={places.ok ? places.data.items : []}
          breadcrumbs={breadcrumbs}
        />
      </Suspense>
      <SiteFooter className="mt-12" />
    </>
  );
}
