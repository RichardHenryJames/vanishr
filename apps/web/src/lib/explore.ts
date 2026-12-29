import type { EventQuery } from '@irl/shared';
import { oneOf, param } from './params';

export const PAGE_SIZE = 12;

export const WHEN = ['today', 'tomorrow', 'weekend', 'week'] as const;
export const HANGOUT_SORTS = ['popular', 'distance', 'going'] as const;

export interface ExploreFilters {
  category?: string;
  when?: NonNullable<EventQuery['when']>;
  sort: (typeof HANGOUT_SORTS)[number];
}

/** Filters from the query string. Unknown values are dropped, so a stale or hand-edited link still shows something. */
export function parseExploreFilters(query: Record<string, string | string[] | undefined>, categoryIds: readonly string[]): ExploreFilters {
  const category = param(query.category, 60);
  return {
    category: category && categoryIds.includes(category) ? category : undefined,
    when: oneOf(param(query.when), WHEN),
    sort: oneOf(param(query.sort), HANGOUT_SORTS) ?? 'popular',
  };
}

/** `/explore` with these filters; the default sort is left out so there is one URL per view. */
export function exploreHref(filters: Partial<ExploreFilters>): string {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.when) params.set('when', filters.when);
  if (filters.sort && filters.sort !== 'popular') params.set('sort', filters.sort);
  const qs = params.toString();
  return qs ? `/explore?${qs}` : '/explore';
}
