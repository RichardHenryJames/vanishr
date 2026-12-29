import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { CollectionScreen } from '@/features/discovery/collection/CollectionScreen';
import { MIN_COLLECTION_ITEMS } from '@/features/discovery/collection/rules';
import { cityLabel } from '@/features/discovery/content/names';
import { itemListLd } from '@/features/discovery/seo';
import { CityRoute } from '@/features/discovery/shared/CityRoute';
import { SiteFooter } from '@/features/discovery/shared/SiteFooter';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getMeta } from '@/lib/city';
import { serverEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';

type Params = Promise<{ id: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const getCollection = cache(async (id: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  return load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 120 }).collections.get(id));
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const [{ t, locale }, { meta }] = await Promise.all([getI18n(), getMeta()]);
  const result = UUID.test(id) ? await getCollection(id) : null;
  if (!result?.ok) return { robots: { index: false } };
  const collection = result.data;
  const city = meta.cities.find((c) => c.slug === collection.citySlug);
  const cityName = city ? cityLabel(city, locale) : collection.citySlug;
  const description = collection.subtitle ?? t('discovery.collection.metaDescription', { title: collection.title, city: cityName });
  const path = `/collections/${collection.id}`;
  return {
    title: collection.title,
    description,
    alternates: { canonical: path },
    // A list with only one or two things in it is a thin page.
    robots: collection.items.length < MIN_COLLECTION_ITEMS ? { index: false, follow: true } : undefined,
    openGraph: { title: collection.title, description, url: path, images: collection.cover ? [collection.cover.urls.lg] : undefined },
  };
}

export default async function CollectionPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const result = await getCollection(id);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const collection = result.data;
  const [{ t, locale }, { meta }] = await Promise.all([getI18n(), getMeta()]);
  const city = meta.cities.find((c) => c.slug === collection.citySlug);
  const cityName = city ? cityLabel(city, locale) : collection.citySlug;
  const breadcrumbs = [
    { name: t('nav.home'), path: '/' },
    { name: cityName, path: `/${collection.citySlug}` },
    { name: collection.title, path: `/collections/${collection.id}` },
  ];
  const site = serverEnv().siteUrl;
  const listed = collection.items.flatMap((item) => {
    if (item.type === 'event') {
      const path = routes.event(item.event.citySlug, item.event.slug);
      return path && item.event.confidence === 'confirmed' ? [{ name: item.event.title, path }] : [];
    }
    if (item.type === 'venue') {
      const path = routes.venue(item.venue.citySlug, item.venue.slug);
      return path && item.venue.confidence !== 'demo' ? [{ name: item.venue.name, path }] : [];
    }
    const path = routes.community(item.community.citySlug, item.community.slug);
    return path && item.community.confidence === 'confirmed' ? [{ name: item.community.name, path }] : [];
  });

  return (
    <>
      <JsonLd data={[breadcrumbLd(site, breadcrumbs), itemListLd(site, collection.title, listed)]} />
      <CityRoute slug={collection.citySlug} pathFor="/{city}" />
      <CollectionScreen collection={collection} cityName={cityName} breadcrumbs={breadcrumbs} />
      <SiteFooter className="mt-12" />
    </>
  );
}
