import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JsonLd } from '@/components/ui/JsonLd';
import { requirePageCity } from '@/features/discovery/city';
import { cityLabel, groupOfTypes } from '@/features/discovery/content/names';
import { hangoutKey, parsePlacesQuery, PLACES_PAGE_SIZE, placesHref } from '@/features/discovery/places/query';
import { PlacesScreen } from '@/features/discovery/places/PlacesScreen';
import { placesTitle } from '@/features/discovery/places/title';
import { itemListLd } from '@/features/discovery/seo';
import { CityRoute } from '@/features/discovery/shared/CityRoute';
import { ComingSoon } from '@/features/discovery/shared/ComingSoon';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import type { SearchParams } from '@/lib/params';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';
import Loading from './loading';

type Params = Promise<{ city: string }>;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: SearchParams }): Promise<Metadata> {
  const { city: slug } = await params;
  const [{ city, meta }, raw, { t, locale }] = await Promise.all([requirePageCity(slug), searchParams, getI18n()]);
  const query = parsePlacesQuery(raw, meta.venueTypes);
  const name = cityLabel(city, locale);
  const title = placesTitle(query.types, meta.venueTypes, locale, name, t);
  const landing = query.types.length <= 1 || groupOfTypes(query.types) !== null;
  const canonical = placesHref(city.slug, { types: landing ? query.types : [] });
  const indexable = city.status === 'live' && landing && !query.q && !query.date && query.sort === 'popular';
  const description = t('discovery.places.metaDescription', { type: title.replace(` ${name}`, ''), city: name });
  return {
    title,
    description,
    alternates: { canonical },
    robots: indexable ? undefined : { index: false, follow: true },
    openGraph: { title, description, url: canonical },
  };
}

export default async function PlacesPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { city: slug } = await params;
  const [{ city, meta }, raw, { t, locale }, session] = await Promise.all([requirePageCity(slug), searchParams, getI18n(), getSession()]);
  if (city.status !== 'live') return <ComingSoon city={city} />;

  const query = parsePlacesQuery(raw, meta.venueTypes);
  const effective = { ...query, sort: query.sort === 'distance' ? ('popular' as const) : query.sort };
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
  const first = await load(() =>
    api.hangouts.list({ city: city.slug, type: effective.types.join(',') || undefined, sort: effective.sort, date: effective.date, q: effective.q, limit: PLACES_PAGE_SIZE }),
  );
  const name = cityLabel(city, locale);
  const title = placesTitle(query.types, meta.venueTypes, locale, name, t);
  const site = serverEnv().siteUrl;
  const initial = first.ok ? { key: hangoutKey(city.slug, effective).join('|'), items: first.data.items, nextCursor: first.data.nextCursor } : { key: '', items: [], nextCursor: null };

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(site, [
            { name: t('nav.home'), path: '/' },
            { name, path: `/${city.slug}` },
            { name: title, path: placesHref(city.slug, { types: query.types }) },
          ]),
          itemListLd(site, title, (first.ok ? first.data.items : []).filter((v) => v.confidence !== 'demo').map((v) => ({ name: v.name, path: `/${v.citySlug}/venues/${v.slug}` }))),
        ]}
      />
      <CityRoute slug={city.slug} pathFor={placesHref('{city}', { types: query.types })} />
      <Suspense fallback={<Loading />}>
        <PlacesScreen city={city} cityName={name} initial={initial} />
      </Suspense>
    </>
  );
}
