import type { EventQuery, LatLng } from '@irl/shared';
import { addDays, todayKey } from '@/lib/dates';
import { isDateKey, oneOf, param } from '@/lib/params';

/** Discovery filters as they appear in the URL, shared by explore, search, map and the city event lists. */
export const WHEN_FILTERS = ['today', 'tomorrow', 'weekend', 'week'] as const;
export const PRICE_FILTERS = ['free', '500', '1000', '2000'] as const;
export const DISTANCE_FILTERS = ['2', '5', '10', '25'] as const;
export const EVENT_SORTS = ['relevance', 'date', 'popular', 'distance'] as const;
/** The furthest day the date range may reach; the API ranks only the next 60 days. */
export const MAX_DAYS_AHEAD = 90;

export type WhenFilter = (typeof WHEN_FILTERS)[number];
export type PriceFilter = (typeof PRICE_FILTERS)[number];
export type DistanceFilter = (typeof DISTANCE_FILTERS)[number];
export type EventSort = (typeof EVENT_SORTS)[number];

export interface DiscoveryFilters {
  q?: string;
  category?: string;
  when?: WhenFilter;
  /** Local dates (YYYY-MM-DD) in the city's time zone, both inclusive. They replace `when`. */
  from?: string;
  to?: string;
  price?: PriceFilter;
  km?: DistanceFilter;
  sort?: EventSort;
}

type RawQuery = Record<string, string | string[] | undefined> | URLSearchParams;

const read = (query: RawQuery, key: string, max?: number) =>
  param(query instanceof URLSearchParams ? (query.get(key) ?? undefined) : query[key], max);

/** Unknown or impossible values are dropped, so a stale or hand-edited link still shows something sensible. */
export function parseFilters(query: RawQuery, categoryIds?: readonly string[]): DiscoveryFilters {
  const category = read(query, 'category', 60);
  let from = read(query, 'from', 10);
  let to = read(query, 'to', 10);
  from = isDateKey(from) ? from : undefined;
  to = isDateKey(to) ? to : undefined;
  if (from && to && to < from) [from, to] = [to, from];
  const filters: DiscoveryFilters = {
    q: read(query, 'q', 80),
    category: category && (!categoryIds || categoryIds.length === 0 || categoryIds.includes(category)) ? category : undefined,
    when: from || to ? undefined : oneOf(read(query, 'when'), WHEN_FILTERS),
    from,
    to,
    price: oneOf(read(query, 'price') ?? (read(query, 'free') === '1' ? 'free' : undefined), PRICE_FILTERS),
    km: oneOf(read(query, 'km'), DISTANCE_FILTERS),
    sort: oneOf(read(query, 'sort'), EVENT_SORTS),
  };
  return compact(filters);
}

const compact = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== '')) as T;

const ORDER: (keyof DiscoveryFilters)[] = ['q', 'category', 'when', 'from', 'to', 'price', 'km', 'sort'];

/** `path?…` with the filters in a fixed order, so the same view always has the same URL. */
export function filtersHref(path: string, filters: DiscoveryFilters, extra: Record<string, string | undefined> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  for (const key of ORDER) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export function patchFilters(filters: DiscoveryFilters, patch: Partial<DiscoveryFilters>): DiscoveryFilters {
  const next = { ...filters, ...patch };
  if (patch.when) {
    delete next.from;
    delete next.to;
  } else if (patch.from || patch.to) delete next.when;
  return compact(next);
}

/** Number of narrowing filters in use (the query and the sort order are not filters). */
export function activeFilterCount(filters: DiscoveryFilters): number {
  return [filters.category, filters.when, filters.from || filters.to, filters.price, filters.km].filter(Boolean).length;
}

/** True when the list needs the visitor's position (distance filter or nearest-first order). */
export function needsLocation(filters: DiscoveryFilters): boolean {
  return Boolean(filters.km) || filters.sort === 'distance';
}

function offsetMinutes(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Math.round((Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - at) / 60_000);
}

/** The UTC instant at which a local calendar day starts in a time zone. */
export function zonedStartOfDay(dateKey: string, timeZone: string): string {
  const [y = 1970, m = 1, d = 1] = dateKey.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - offsetMinutes(guess, timeZone) * 60_000;
  return new Date(guess - offsetMinutes(first, timeZone) * 60_000).toISOString();
}

export interface QueryContext {
  city: string;
  timezone: string;
  coords?: LatLng | null;
  limit?: number;
}

/** The `/v1/events` query for these filters. Distance needs a position and is ignored without one. */
export function toEventQuery(filters: DiscoveryFilters, { city, timezone, coords, limit }: QueryContext): EventQuery {
  const query: EventQuery = { city, limit };
  if (filters.q) query.q = filters.q;
  if (filters.category) query.category = filters.category;
  if (filters.when) query.when = filters.when;
  if (filters.from) query.from = zonedStartOfDay(filters.from, timezone);
  if (filters.to) query.to = zonedStartOfDay(addDays(filters.to, 1), timezone);
  if (filters.price === 'free') query.free = true;
  else if (filters.price) query.priceMax = Number(filters.price);
  if (coords && needsLocation(filters)) {
    query.lat = coords.lat;
    query.lng = coords.lng;
    if (filters.km) query.radiusKm = Number(filters.km);
  }
  if (filters.sort && (filters.sort !== 'distance' || coords)) query.sort = filters.sort;
  return query;
}

/** Bounds of the date picker: today to `MAX_DAYS_AHEAD` days from now, in the city's time zone. */
export function datePickerBounds(timezone: string, now: Date = new Date()): { min: string; max: string } {
  const min = todayKey(timezone, now);
  return { min, max: addDays(min, MAX_DAYS_AHEAD) };
}

/** "₹500" for the city's currency and language. */
export function formatAmount(amount: number, currency: string, locale: 'en' | 'hi'): string {
  return new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}
