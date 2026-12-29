import type { Translate } from '@/i18n/translate';
import type { DiscoveryFilters } from '../filters';

/** The heading (and page title) that matches the filters in use. */
export function eventsTitle(filters: DiscoveryFilters, city: string, category: string | null, t: Translate): string {
  if (category) return t('discovery.events.categoryTitle', { category, city });
  if (filters.when === 'today') return t('discovery.events.todayTitle', { city });
  if (filters.when === 'tomorrow') return t('discovery.events.tomorrowTitle', { city });
  if (filters.when === 'weekend') return t('discovery.events.weekendTitle', { city });
  if (filters.when === 'week') return t('discovery.events.weekTitle', { city });
  return t('discovery.events.title', { city });
}
