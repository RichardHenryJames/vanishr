import type { EventQuery, LatLng } from '@irl/shared';
import { dayRange } from './time';

export type WhenFilter = 'today' | 'tomorrow' | 'weekend' | 'week';
export type SortOption = 'relevance' | 'date' | 'popular' | 'distance';

export interface EventFilters {
  when: WhenFilter | null;
  /** A specific local date (YYYY-MM-DD); wins over `when`. */
  date: string | null;
  category: string | null;
  free: boolean;
  priceMax: number | null;
  radiusKm: number | null;
  sort: SortOption;
}

export const NO_FILTERS: EventFilters = { when: null, date: null, category: null, free: false, priceMax: null, radiusKm: null, sort: 'relevance' };

export const PRICE_STEPS = [300, 500, 1000, 2500];
export const RADIUS_STEPS = [2, 5, 10, 25];
const WHEN: WhenFilter[] = ['today', 'tomorrow', 'weekend', 'week'];
const SORTS: SortOption[] = ['relevance', 'date', 'popular', 'distance'];

export function filtersFromParams(params: { category?: string; when?: string; sort?: string; date?: string; free?: string; priceMax?: string }): EventFilters {
  const free = params.free === '1' || params.free === 'true';
  const price = Number(params.priceMax);
  return {
    ...NO_FILTERS,
    category: params.category || null,
    when: WHEN.includes(params.when as WhenFilter) ? (params.when as WhenFilter) : null,
    date: params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : null,
    sort: SORTS.includes(params.sort as SortOption) ? (params.sort as SortOption) : 'relevance',
    free,
    priceMax: !free && price > 0 ? price : null,
  };
}

export function toEventQuery(filters: EventFilters, city: string, timezone: string, coords: LatLng | null): EventQuery {
  const query: EventQuery = { city, limit: 20 };
  if (filters.date) Object.assign(query, dayRange(filters.date, timezone));
  else if (filters.when) query.when = filters.when;
  if (filters.category) query.category = filters.category;
  if (filters.free) query.free = true;
  else if (filters.priceMax !== null) query.priceMax = filters.priceMax;
  if (coords) {
    query.lat = coords.lat;
    query.lng = coords.lng;
    if (filters.radiusKm !== null) query.radiusKm = filters.radiusKm;
  }
  // Distance needs coordinates; without them the server would reject the request.
  const sort = filters.sort === 'distance' && !coords ? 'relevance' : filters.sort;
  if (sort !== 'relevance') query.sort = sort;
  return query;
}

/** How many choices differ from the defaults (shown on the filter button). */
export function activeCount(filters: EventFilters): number {
  return [filters.when || filters.date, filters.category, filters.free || filters.priceMax !== null, filters.radiusKm !== null, filters.sort !== 'relevance'].filter(Boolean)
    .length;
}

export type ExploreSegment = 'events' | 'places';

/** Explore opens on places, photo first, unless the link asks for events or for something dated or priced. */
export function initialSegment(params: { segment?: string; when?: string; date?: string; free?: string; priceMax?: string }): ExploreSegment {
  if (params.segment === 'places' || params.segment === 'events') return params.segment;
  return params.when || params.date || params.free || params.priceMax ? 'events' : 'places';
}

/**
 * Events asked for by a link fall back to places while nothing is scheduled (production starts this way), but not once the
 * person has asked for events. `found` is the size of the first page of events, undefined until it arrives.
 */
export function exploreView(segment: ExploreSegment, filters: EventFilters, found: number | undefined, askedForEvents: boolean) {
  // A category alone still counts: places can be filtered by it too.
  const nothingScheduled = found === 0 && activeCount(filters) === (filters.category ? 1 : 0);
  const view: ExploreSegment = segment === 'events' && nothingScheduled && !askedForEvents ? 'places' : segment;
  return { view, nothingScheduled };
}
