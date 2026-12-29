import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cityLabel } from '@/features/discovery/content/names';
import { MapScreen } from '@/features/discovery/map/MapScreen';
import { mapStart } from '@/features/discovery/map/start';
import { getI18n } from '@/i18n/server';
import { getCity } from '@/lib/city';
import { param, type SearchParams } from '@/lib/params';
import Loading from './loading';

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const [query, { t, locale }, city] = await Promise.all([searchParams, getI18n(), getCity()]);
  const name = cityLabel(city, locale);
  return {
    title: t('discovery.map.heading', { city: name }),
    description: t('discovery.map.metaDescription', { city: name }),
    alternates: { canonical: '/map' },
    robots: Object.keys(query).length > 0 ? { index: false, follow: true } : undefined,
  };
}

export default async function MapPage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { locale }, city] = await Promise.all([searchParams, getI18n(), getCity()]);
  const start = mapStart(city, param(query.at, 40), param(query.z, 5));
  return (
    <Suspense fallback={<Loading />}>
      <MapScreen key={city.slug} city={city} cityName={cityLabel(city, locale)} start={start} />
    </Suspense>
  );
}
