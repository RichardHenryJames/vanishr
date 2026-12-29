import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VenueDetailView } from '@/components/detail/VenueDetailView';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load } from '@/lib/api/server';
import { getMeta } from '@/lib/city';
import { buildDays } from '@/lib/dates';
import { detailApi, getVenue } from '@/lib/detail';
import { serverEnv } from '@/lib/env';
import { breadcrumbLd, placeLd } from '@/lib/seo';

type Params = Promise<{ city: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city, slug } = await params;
  const [result, { t }] = await Promise.all([getVenue(city, slug), getI18n()]);
  if (!result.ok) return { title: t('states.errorTitle'), robots: { index: false } };
  const venue = result.data;
  const path = `/${venue.citySlug}/venues/${venue.slug}`;
  const title = venue.locality ? `${venue.name}, ${venue.locality}` : venue.name;
  const description = venue.description?.slice(0, 160) ?? t('going.subtitle');
  const image = { url: `/og/venues/${venue.citySlug}/${venue.slug}`, width: 1200, height: 630, alt: venue.name };
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: venue.confidence === 'demo' ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: path, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}

export default async function VenuePage({ params }: { params: Params }) {
  const { city, slug } = await params;
  const result = await getVenue(city, slug);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const venue = result.data;
  const [{ meta }, { t }, api] = await Promise.all([getMeta(), getI18n(), detailApi()]);
  const venueCity = meta.cities.find((c) => c.slug === venue.citySlug) ?? null;
  const timezone = venueCity?.timezone ?? 'Asia/Kolkata';
  const going = await load(() => api.venues.going(venue.id, { from: buildDays(timezone, 1)[0], days: 14 }));
  const site = serverEnv().siteUrl;
  const path = `/${venue.citySlug}/venues/${venue.slug}`;

  return (
    <>
      <JsonLd
        data={[
          placeLd(site, venue, venueCity, path),
          breadcrumbLd(site, [
            { name: t('nav.home'), path: '/' },
            { name: venueCity?.name ?? venue.citySlug, path: '/explore' },
            { name: venue.name, path },
          ]),
        ]}
      />
      <VenueDetailView venue={venue} timezone={timezone} going={going.ok ? going.data : undefined} />
    </>
  );
}
