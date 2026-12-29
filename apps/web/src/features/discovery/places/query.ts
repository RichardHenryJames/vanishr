import type { HangoutCard, VenueType } from '@irl/shared';
import { isDateKey, oneOf, param } from '@/lib/params';

export const HANGOUT_SORTS = ['popular', 'distance', 'going'] as const;
export type HangoutSort = (typeof HANGOUT_SORTS)[number];
export const PLACES_PAGE_SIZE = 18;

export interface PlacesQuery {
  /** Venue type ids; empty means every kind. */
  types: string[];
  sort: HangoutSort;
  date?: string;
  q?: string;
  view: 'list' | 'map';
}

/** Unknown types are dropped, so an old link still lists places. */
export function parsePlacesQuery(query: Record<string, string | string[] | undefined> | URLSearchParams, venueTypes: readonly VenueType[]): PlacesQuery {
  const get = (key: string, max?: number) => param(query instanceof URLSearchParams ? (query.get(key) ?? undefined) : query[key], max);
  const known = new Set(venueTypes.map((v) => v.id));
  const types = [...new Set((get('type', 400) ?? '').split(',').map((s) => s.trim()).filter((s) => s && (known.size === 0 || known.has(s))))].slice(0, 10);
  const date = get('date', 10);
  return {
    types,
    sort: oneOf(get('sort'), HANGOUT_SORTS) ?? 'popular',
    date: isDateKey(date) ? date : undefined,
    q: get('q', 80),
    view: get('view') === 'map' ? 'map' : 'list',
  };
}

export function placesHref(city: string, query: Partial<PlacesQuery>): string {
  const params = new URLSearchParams();
  if (query.types?.length) params.set('type', query.types.join(','));
  if (query.sort && query.sort !== 'popular') params.set('sort', query.sort);
  if (query.date) params.set('date', query.date);
  if (query.q) params.set('q', query.q);
  if (query.view === 'map') params.set('view', 'map');
  const qs = params.toString().replace(/%2C/g, ',');
  return qs ? `/${city}/places?${qs}` : `/${city}/places`;
}

export const hangoutKey = (city: string, query: PlacesQuery) => [city, query.types.join(','), query.sort, query.date ?? '', query.q ?? ''] as const;

export interface PlacesInitial {
  key: string;
  items: HangoutCard[];
  nextCursor: string | null;
}
