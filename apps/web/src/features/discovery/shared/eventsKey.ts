import { filtersHref, type DiscoveryFilters } from '../filters';

/** Shared by server pages and client screens, so it must not live in a `'use client'` module. */
export const EVENTS_PAGE_SIZE = 18;

/** Identifies the filters a server-rendered first page was fetched for. */
export const eventsKey = (city: string, filters: DiscoveryFilters) => `${city}${filtersHref('', filters)}`;
