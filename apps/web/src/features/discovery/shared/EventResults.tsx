'use client';

import type { EventCard as EventCardData, Page } from '@irl/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { filtersHref, needsLocation, toEventQuery, type DiscoveryFilters } from '../filters';

export const EVENTS_PAGE_SIZE = 18;

export interface EventsInitial {
  /** Filters the server rendered, as a JSON key. */
  key: string;
  page: Page<EventCardData> | null;
}

export const eventsKey = (city: string, filters: DiscoveryFilters) => `${city}${filtersHref('', filters)}`;

export function useEventResults(city: string, timezone: string, filters: DiscoveryFilters, initial?: EventsInitial) {
  const near = useNearMe();
  const coords = needsLocation(filters) ? near.coords : null;
  const key = eventsKey(city, filters);
  return useInfiniteQuery({
    queryKey: ['events', key, coords],
    queryFn: ({ pageParam }) => browserApi().events.list({ ...toEventQuery(filters, { city, timezone, coords, limit: EVENTS_PAGE_SIZE }), cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: initial?.page && initial.key === key && !coords ? { pages: [initial.page], pageParams: [undefined] } : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

interface EventResultsProps {
  query: ReturnType<typeof useEventResults>;
  empty: ReactNode;
  className?: string;
}

export const EVENT_GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

/** Event cards with skeletons while loading, a dimmed previous page while filters change, and "show more". */
export function EventResults({ query, empty, className }: EventResultsProps) {
  const { t, tn } = useI18n();
  const events = query.data?.pages.flatMap((p) => p.items) ?? [];

  if (query.isPending) {
    return (
      <div className={cn(EVENT_GRID, className)} aria-busy="true">
        <span className="sr-only">{t('a11y.loadingContent')}</span>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={cn('skeleton aspect-[4/5] !rounded-card', i > 1 && 'hidden sm:block')} />
        ))}
      </div>
    );
  }
  if (query.isError && events.length === 0) return <ErrorState onRetry={() => void query.refetch()} />;

  return (
    <div className={className}>
      <p role="status" className="sr-only">
        {!query.isPlaceholderData ? tn('discovery.events.count', events.length) : ''}
      </p>
      {events.length === 0 ? (
        empty
      ) : (
        <ul className={cn('stagger', EVENT_GRID, query.isPlaceholderData && 'opacity-60 transition-opacity')} aria-busy={query.isPlaceholderData}>
          {events.map((e, i) => (
            <li key={e.id}>
              <EventCard event={e} priority={i === 0} />
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage ? (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" loading={query.isFetchingNextPage} loadingLabel={t('common.loading')} onClick={() => void query.fetchNextPage()}>
            {t('discovery.events.loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
