import { router, type Href } from 'expo-router';
import type { CollectionRef, EventCard, VenueSummary } from '@irl/shared';
import { queryClient } from '@/api/queryClient';
import { track } from '@/analytics/track';
import { parseLink } from '@/linking/parse';
import { claimCover } from './transition';

const seg = encodeURIComponent;

/** Cards seed this so the detail screen can draw its cover and title at once, before the full record arrives. */
export const eventPreviewKey = (citySlug: string, slug: string) => ['eventPreview', citySlug, slug] as const;
export const venuePreviewKey = (citySlug: string, slug: string) => ['venuePreview', citySlug, slug] as const;
export const collectionPreviewKey = (id: string) => ['collectionPreview', id] as const;

export function openCollection(collection: CollectionRef, surface: string) {
  claimCover('collection', collection.id, surface);
  queryClient.setQueryData(collectionPreviewKey(collection.id), collection);
  router.push(`/collection/${seg(collection.id)}` as Href);
}

export function openEvent(event: EventCard, surface: string) {
  claimCover('event', event.id, surface);
  queryClient.setQueryData(eventPreviewKey(event.citySlug, event.slug), event);
  track('event_click', { entityType: 'event', entityId: event.id, surface });
  router.push(`/event/${seg(event.citySlug)}/${seg(event.slug)}` as Href);
}

export function openVenue(venue: VenueSummary, surface: string, date?: string) {
  claimCover('venue', venue.id, surface);
  queryClient.setQueryData(venuePreviewKey(venue.citySlug, venue.slug), venue);
  router.push({ pathname: '/venue/[city]/[slug]', params: { city: venue.citySlug, slug: venue.slug, ...(date ? { date } : {}) } } as unknown as Href);
}

export function openEventBySlug(citySlug: string, slug: string) {
  router.push(`/event/${seg(citySlug)}/${seg(slug)}` as Href);
}

export function openVenueBySlug(citySlug: string, slug: string) {
  router.push(`/venue/${seg(citySlug)}/${seg(slug)}` as Href);
}

export const openCommunity = (citySlug: string, slug: string) => router.push(`/community/${seg(citySlug)}/${seg(slug)}` as Href);
export const openCommunities = () => router.push('/communities' as Href);
export const openUser = (username: string) => router.push(`/u/${seg(username)}` as Href);
export const openOrganizer = (slug: string) => router.push(`/o/${seg(slug)}` as Href);
export const openPlan = (id: string) => router.push(`/plan/${seg(id)}` as Href);

export function openCreatePlan(params: { venueId?: string; eventId?: string; date?: string }) {
  if (params.venueId && params.date) track('plan_from_going', { entityType: 'venue', entityId: params.venueId });
  router.push({ pathname: '/create/plan', params: clean(params) } as unknown as Href);
}

export function openCreateGoing(params: { venueId: string; date?: string }) {
  router.push({ pathname: '/create/going', params: clean(params) } as unknown as Href);
}

export function openSearch(params: { q?: string; tab?: string } = {}) {
  router.push({ pathname: '/search', params: clean(params) } as unknown as Href);
}

export function openMap(params: { mode?: 'events' | 'places'; category?: string; lat?: number; lng?: number; when?: string; date?: string; free?: string; priceMax?: number } = {}) {
  router.push({ pathname: '/map', params: clean(params) } as unknown as Href);
}

export function openHangouts(params: { type?: string; sort?: string; city?: string; date?: string } = {}) {
  router.push({ pathname: '/hangouts', params: clean(params) } as unknown as Href);
}

export interface ExploreParams {
  category?: string;
  when?: string;
  sort?: string;
  free?: '1';
  segment?: 'events' | 'places';
}

/** Explore is a tab: navigate (not push) and add a nonce so tapping the same shortcut twice applies the filter again. */
export function openExplore(params: ExploreParams = {}) {
  router.navigate({ pathname: '/explore', params: clean({ ...params, at: String(Date.now()) }) } as unknown as Href);
}

/** Turns the API's "see all" web paths (/{city}/events?when=today, /hangouts?type=cafe ...) into app screens. */
export function seeAllAction(path: string | null): (() => void) | null {
  if (!path) return null;
  const [rawPath = '', query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  const parts = rawPath.split('/').filter(Boolean);
  if (parts[0] === 'hangouts') {
    return () => openHangouts({ type: params.get('type') ?? undefined, sort: params.get('sort') ?? undefined, city: params.get('city') ?? undefined });
  }
  if (parts[0] === 'me' && parts[1] === 'going') return () => router.navigate('/profile' as Href);
  if (parts[1] === 'events' && parts.length === 2) {
    return () => openExplore({ category: params.get('category') ?? undefined, when: params.get('when') ?? undefined, sort: params.get('sort') ?? undefined, segment: 'events' });
  }
  if (parts[1] === 'venues' && parts.length === 2) return () => openHangouts({ city: parts[0] });
  if (parts[1] === 'communities' && parts.length === 2) return openCommunities;
  if (parts[0] === 'explore') return () => openExplore({ category: params.get('category') ?? undefined, when: params.get('when') ?? undefined });
  const link = parseLink(path);
  return link ? () => router.push(link as Href) : null;
}

function clean(params: Record<string, string | number | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
}
