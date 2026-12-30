import { formatEventWhen, priceText } from '@irl/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { cityLabel } from '@/features/discovery/content/names';
import { EventScreen } from '@/features/discovery/event/EventScreen';
import { getI18n } from '@/i18n/server';
import { load } from '@/lib/api/server';
import { getMeta } from '@/lib/city';
import { detailApi, getEvent } from '@/lib/detail';
import { serverEnv } from '@/lib/env';
import { breadcrumbLd, eventLd } from '@/lib/seo';

type Params = Promise<{ city: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city, slug } = await params;
  const [result, { t, locale }] = await Promise.all([getEvent(city, slug), getI18n()]);
  if (!result.ok) return { title: t('states.errorTitle'), robots: { index: false } };
  const event = result.data;
  const path = `/${event.citySlug}/events/${event.slug}`;
  const facts = [
    event.startsAt ? formatEventWhen(event.startsAt, event.timezone, locale) : null,
    event.venue?.name ?? event.locationName,
    priceText(event),
  ]
    .filter(Boolean)
    .join(' · ');
  const description = [facts, event.description?.replace(/\s+/g, ' ')].filter(Boolean).join('. ').slice(0, 180) || t('app.description');
  const image = { url: `/og/events/${event.citySlug}/${event.slug}`, width: 1200, height: 630, alt: event.title };
  return {
    title: event.title,
    description,
    alternates: { canonical: path },
    // Sample, undated, unlisted and unpublished events must not be indexed as if they were real, public listings.
    robots:
      event.confidence === 'confirmed' && event.visibility === 'public' && (event.status === 'published' || event.status === 'cancelled')
        ? undefined
        : { index: false, follow: true },
    openGraph: { title: event.title, description, url: path, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title: event.title, description, images: [image.url] },
  };
}

export default async function EventPage({ params }: { params: Params }) {
  const { city, slug } = await params;
  const result = await getEvent(city, slug);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const event = result.data;
  const api = await detailApi();
  const [similar, { meta }, { t, locale }] = await Promise.all([load(() => api.events.similar(event.id)), getMeta(), getI18n()]);
  const site = serverEnv().siteUrl;
  const path = `/${event.citySlug}/events/${event.slug}`;
  const cityRecord = meta.cities.find((c) => c.slug === event.citySlug);
  const cityName = cityRecord ? cityLabel(cityRecord, locale) : event.citySlug;
  const breadcrumbs = [
    { name: t('nav.home'), path: '/' },
    { name: cityName, path: `/${event.citySlug}` },
    { name: event.category.name, path: `/${event.citySlug}/events/c/${event.category.id}` },
    { name: event.title, path },
  ];

  return (
    <>
      <JsonLd data={[eventLd(site, event, path), breadcrumbLd(site, breadcrumbs)]} />
      <EventScreen key={event.id} event={event} similar={similar.ok ? similar.data : []} breadcrumbs={breadcrumbs} cityName={cityName} now={new Date().toISOString()} />
    </>
  );
}
