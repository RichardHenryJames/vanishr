import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EventDetailView } from '@/components/detail/EventDetailView';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load } from '@/lib/api/server';
import { getMeta } from '@/lib/city';
import { detailApi, getEvent } from '@/lib/detail';
import { serverEnv } from '@/lib/env';
import { routes } from '@/lib/routes';
import { breadcrumbLd, eventLd } from '@/lib/seo';

type Params = Promise<{ city: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city, slug } = await params;
  const [result, { t }] = await Promise.all([getEvent(city, slug), getI18n()]);
  if (!result.ok) return { title: t('states.errorTitle'), robots: { index: false } };
  const event = result.data;
  const path = `/${event.citySlug}/events/${event.slug}`;
  const description = event.description?.slice(0, 160) ?? t('app.description');
  const image = { url: `/og/events/${event.citySlug}/${event.slug}`, width: 1200, height: 630, alt: event.title };
  return {
    title: event.title,
    description,
    alternates: { canonical: path },
    // Sample and undated content must not be indexed as if it were a real event.
    robots: event.confidence === 'confirmed' && event.visibility === 'public' ? undefined : { index: false, follow: true },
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
  const [similar, { meta }, { t }] = await Promise.all([load(() => api.events.similar(event.id)), getMeta(), getI18n()]);
  const site = serverEnv().siteUrl;
  const path = `/${event.citySlug}/events/${event.slug}`;
  const cityName = meta.cities.find((c) => c.slug === event.citySlug)?.name ?? event.citySlug;
  const venueHref = event.venueDetail ? routes.venue(event.venueDetail.citySlug, event.venueDetail.slug) : null;
  const ld = [
    eventLd(site, event, path),
    breadcrumbLd(site, [
      { name: t('nav.home'), path: '/' },
      { name: cityName, path: '/explore' },
      { name: event.title, path },
    ]),
  ].filter((item) => item !== null);

  return (
    <>
      <JsonLd data={ld} />
      <EventDetailView event={event} similar={similar.ok ? similar.data : []} venueHref={venueHref} />
    </>
  );
}
