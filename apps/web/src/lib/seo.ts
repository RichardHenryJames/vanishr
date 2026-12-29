import type { City, EventDetail, VenueDetail } from '@irl/shared';

type Ld = Record<string, unknown>;

/** Serialises JSON-LD for a `<script>` element; `<` is escaped so user text can never close the tag. */
export function jsonLdString(data: Ld | Ld[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const abs = (siteUrl: string, path: string) => new URL(path, siteUrl).toString();

export function organizationLd(siteUrl: string): Ld {
  return { '@context': 'https://schema.org', '@type': 'Organization', name: 'IRL Around', url: abs(siteUrl, '/'), logo: abs(siteUrl, '/icon-512.png') };
}

export function breadcrumbLd(siteUrl: string, items: { name: string; path: string }[]): Ld {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, item: abs(siteUrl, item.path) })),
  };
}

const geo = (point: { lat: number; lng: number } | null) => (point ? { '@type': 'GeoCoordinates', latitude: point.lat, longitude: point.lng } : undefined);

/**
 * schema.org/Event. Only for confirmed events with a start time: search engines must never see sample data or undated
 * suggestions presented as real events.
 */
export function eventLd(siteUrl: string, event: EventDetail, path: string): Ld | null {
  if (event.confidence !== 'confirmed' || !event.startsAt) return null;
  const placeName = event.venue?.name ?? event.locationName ?? event.address;
  const offers = event.price.isFree || event.price.min !== null
    ? { '@type': 'Offer', price: event.price.isFree ? 0 : event.price.min, priceCurrency: event.price.currency, url: event.bookingUrl ?? abs(siteUrl, path), availability: 'https://schema.org/InStock' }
    : undefined;
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.description ?? undefined,
    startDate: event.startsAt,
    endDate: event.endsAt ?? undefined,
    eventStatus: `https://schema.org/${event.status === 'cancelled' ? 'EventCancelled' : 'EventScheduled'}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: abs(siteUrl, path),
    image: event.images.length ? event.images.map((i) => i.urls.lg) : event.cover ? [event.cover.urls.lg] : undefined,
    location: placeName ? { '@type': 'Place', name: placeName, address: event.address ?? placeName, geo: geo(event.location) } : undefined,
    offers,
    organizer: event.organizer ? { '@type': 'Organization', name: event.organizer.name } : undefined,
  };
}

const PLACE_TYPES: Record<string, string> = {
  restaurant: 'Restaurant', cafe: 'CafeOrCoffeeShop', bar: 'BarOrPub', pub: 'BarOrPub', brewery: 'Brewery', nightclub: 'NightClub',
  park: 'Park', garden: 'Park', museum: 'Museum', art_gallery: 'ArtGallery', cinema: 'MovieTheater', theatre: 'PerformingArtsTheater',
  mall: 'ShoppingCenter', bowling: 'BowlingAlley', bookstore: 'BookStore', beach: 'Beach',
};

export function placeLd(siteUrl: string, venue: VenueDetail, city: Pick<City, 'name' | 'countryCode'> | null, path: string): Ld | null {
  if (venue.confidence === 'demo') return null;
  return {
    '@context': 'https://schema.org',
    '@type': PLACE_TYPES[venue.venueType] ?? 'Place',
    name: venue.name,
    description: venue.description ?? undefined,
    url: abs(siteUrl, path),
    image: venue.images.length ? venue.images.map((i) => i.urls.lg) : venue.cover ? [venue.cover.urls.lg] : undefined,
    address: { '@type': 'PostalAddress', streetAddress: venue.address ?? venue.locality ?? undefined, addressLocality: city?.name, addressCountry: city?.countryCode },
    geo: geo(venue.location),
    sameAs: venue.website ?? undefined,
  };
}

/** Only https links from API data are rendered as external links. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
