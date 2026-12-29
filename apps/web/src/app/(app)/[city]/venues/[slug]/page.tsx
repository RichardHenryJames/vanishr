import type { HangoutCard, VenueDetail } from '@irl/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { cityLabel, typePlural } from '@/features/discovery/content/names';
import { PlaceScreen } from '@/features/discovery/place/PlaceScreen';
import { venueNoIndex } from '@/features/discovery/place/seo';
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
  const [result, { t, locale }] = await Promise.all([getVenue(city, slug), getI18n()]);
  if (!result.ok) return { title: t('states.errorTitle'), robots: { index: false } };
  const venue = result.data;
  const path = `/${venue.citySlug}/venues/${venue.slug}`;
  const title = venue.locality ? `${venue.name}, ${venue.locality}` : venue.name;
  const { meta } = await getMeta();
  const type = meta.venueTypes.find((v) => v.id === venue.venueType)?.names[locale] ?? '';
  const cityRecord = meta.cities.find((c) => c.slug === venue.citySlug);
  const description =
    venue.description?.replace(/\s+/g, ' ').slice(0, 160) ??
    [type, venue.locality, cityRecord ? cityLabel(cityRecord, locale) : null].filter(Boolean).join(', ') + `. ${t('going.subtitle')}`;
  const image = { url: `/og/venues/${venue.citySlug}/${venue.slug}`, width: 1200, height: 630, alt: venue.name };
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: (await venueNoIndex(venue)) ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: path, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}

/** Other places of the same type within a few kilometres. */
async function nearbyPlaces(venue: VenueDetail): Promise<HangoutCard[]> {
  const api = await detailApi();
  const result = await load(() =>
    api.hangouts.list({ city: venue.citySlug, type: venue.venueType, lat: venue.location.lat, lng: venue.location.lng, sort: 'distance', radiusKm: 5, limit: 9 }),
  );
  if (!result.ok) return [];
  // Distances are from this place, not from the visitor, so they are not shown as "away".
  return result.data.items.filter((h) => h.id !== venue.id).slice(0, 8).map((h) => ({ ...h, distanceKm: null }));
}

export default async function VenuePage({ params }: { params: Params }) {
  const { city, slug } = await params;
  const result = await getVenue(city, slug);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const venue = result.data;
  const [{ meta }, { t, locale }, api] = await Promise.all([getMeta(), getI18n(), detailApi()]);
  const venueCity = meta.cities.find((c) => c.slug === venue.citySlug) ?? null;
  const timezone = venueCity?.timezone ?? 'Asia/Kolkata';
  const [going, nearby] = await Promise.all([load(() => api.venues.going(venue.id, { from: buildDays(timezone, 1)[0], days: 14 })), nearbyPlaces(venue)]);
  const site = serverEnv().siteUrl;
  const path = `/${venue.citySlug}/venues/${venue.slug}`;
  const cityName = venueCity ? cityLabel(venueCity, locale) : venue.citySlug;
  const typeName = meta.venueTypes.find((v) => v.id === venue.venueType)?.names[locale] ?? '';
  const breadcrumbs = [
    { name: t('nav.home'), path: '/' },
    { name: cityName, path: `/${venue.citySlug}` },
    { name: typePlural(venue.venueType, locale, typeName) || t('discovery.footer.places'), path: `/${venue.citySlug}/places?type=${venue.venueType}` },
    { name: venue.name, path },
  ];

  return (
    <>
      <JsonLd data={[placeLd(site, venue, venueCity, path), breadcrumbLd(site, breadcrumbs)]} />
      <PlaceScreen key={venue.id} venue={venue} timezone={timezone} cityName={cityName} going={going.ok ? going.data : undefined} nearby={nearby} breadcrumbs={breadcrumbs} />
    </>
  );
}
