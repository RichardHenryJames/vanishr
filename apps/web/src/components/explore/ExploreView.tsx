'use client';

import type { EventCard as EventCardData, HangoutCard as HangoutData, Page } from '@irl/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { HangoutCard } from '@/components/cards/PlaceCards';
import { Rail } from '@/components/motion/Rail';
import { useCity, useLocalName, useMeta, cityDisplayName } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { exploreHref, PAGE_SIZE, WHEN, type ExploreFilters } from '@/lib/explore';
import { useNearMe } from '@/lib/hooks/useNearMe';

const GRID = 'stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

function FilterLink({ href, active, children, icon }: { href: string; active: boolean; children: ReactNode; icon?: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      replace
      aria-current={active ? 'true' : undefined}
      className={cn('press inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-meta font-extrabold transition-colors', active ? 'bg-accent text-on-accent' : 'bg-raised text-fg shadow-card hover:bg-sunken')}
    >
      {icon}
      {children}
    </Link>
  );
}

function useMore<T>(key: readonly unknown[], load: (cursor: string | undefined) => Promise<Page<T>>, initial: Page<T> | null) {
  return useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: initial ? { pages: [initial], pageParams: [undefined] } : undefined,
    staleTime: 60_000,
  });
}

function Results({ query, empty, children }: { query: ReturnType<typeof useMore<unknown>>; empty: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  if (query.isPending) {
    return (
      <div className={GRID} aria-busy="true" aria-label={t('a11y.loadingContent')}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton aspect-[4/5] rounded-card sm:aspect-[3/4]" />
        ))}
      </div>
    );
  }
  if (!query.data) return <ErrorState compact onRetry={() => void query.refetch()} />;
  if (query.data.pages.every((p) => p.items.length === 0)) return <>{empty}</>;
  return (
    <>
      {children}
      {query.hasNextPage ? (
        <div className="mt-5 flex justify-center">
          <Button variant="secondary" onClick={() => void query.fetchNextPage()} loading={query.isFetchingNextPage} loadingLabel={t('common.loading')}>
            {t('explore.loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** Browse by day and category: events first, then the places where people are going. Filters live in the URL. */
export function ExploreView({ filters, events, hangouts }: { filters: ExploreFilters; events: Page<EventCardData> | null; hangouts: Page<HangoutData> | null }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { city } = useCity();
  const { meta } = useMeta();
  const localName = useLocalName();
  const near = useNearMe();
  const byDistance = filters.sort === 'distance' && near.status === 'on' && near.coords !== null;
  const cityName = cityDisplayName(city, locale);

  const eventQuery = useMore<EventCardData>(
    ['explore-events', city.slug, filters.category, filters.when],
    (cursor) => browserApi().events.list({ city: city.slug, category: filters.category, when: filters.when, cursor, limit: PAGE_SIZE }),
    events,
  );
  const hangoutSort = byDistance ? 'distance' : filters.sort === 'going' ? 'going' : 'popular';
  const hangoutQuery = useMore<HangoutData>(
    ['explore-hangouts', city.slug, filters.category, hangoutSort, byDistance ? near.coords : null],
    (cursor) =>
      browserApi().hangouts.list({ city: city.slug, category: filters.category, sort: hangoutSort, lat: byDistance ? near.coords!.lat : undefined, lng: byDistance ? near.coords!.lng : undefined, cursor, limit: PAGE_SIZE }),
    byDistance ? null : hangouts,
  );

  const setSort = (sort: ExploreFilters['sort']) => {
    if (sort === 'distance' && near.status !== 'on') near.request();
    router.replace(exploreHref({ ...filters, sort }), { scroll: false });
  };

  const filtered = Boolean(filters.category || filters.when);
  return (
    <div className="flex flex-col gap-8">
      <div>
        <PageHeader title={t('explore.title')} subtitle={t('explore.subtitle', { city: cityName })} />
        <div className="flex flex-col gap-3">
          <Rail label={t('explore.categories')} gap={8} stagger={false}>
            <FilterLink href={exploreHref({ ...filters, category: undefined })} active={!filters.category}>
              {t('explore.allCategories')}
            </FilterLink>
            {meta.categories.map((c) => (
              <FilterLink key={c.id} href={exploreHref({ ...filters, category: filters.category === c.id ? undefined : c.id })} active={filters.category === c.id} icon={<ApiIcon name={c.icon} size={16} />}>
                {localName(c.names)}
              </FilterLink>
            ))}
          </Rail>
        </div>
      </div>

      <section aria-labelledby="explore-events">
        <div id="explore-events">
          <SectionHeader title={t('explore.events')} subtitle={t('explore.eventsHint', { city: cityName })} />
        </div>
        <Rail label={t('time.anytime')} gap={8} stagger={false} className="mb-4">
          <FilterLink href={exploreHref({ ...filters, when: undefined })} active={!filters.when}>
            {t('explore.when.any')}
          </FilterLink>
          {WHEN.map((when) => (
            <FilterLink key={when} href={exploreHref({ ...filters, when })} active={filters.when === when}>
              {t(`explore.when.${when}`)}
            </FilterLink>
          ))}
        </Rail>
        <Results
          query={eventQuery}
          empty={
            <EmptyState
              compact
              art="no-events"
              title={t('explore.noEvents')}
              body={t('explore.noEventsBody')}
              action={
                filtered ? (
                  <Link href="/explore" replace scroll={false} className="press inline-flex min-h-11 items-center rounded-control bg-raised px-5 text-button font-bold shadow-card">
                    {t('explore.clearFilters')}
                  </Link>
                ) : undefined
              }
            />
          }
        >
          <ul className={GRID}>
            {eventQuery.data?.pages.flatMap((p) => p.items).map((e, i) => (
              <li key={e.id}>
                <EventCard event={e} priority={i === 0} />
              </li>
            ))}
          </ul>
        </Results>
      </section>

      <section aria-labelledby="explore-hangouts">
        <div id="explore-hangouts">
          <SectionHeader title={t('explore.hangouts')} subtitle={t('explore.hangoutsHint')} />
        </div>
        <div className="mb-4">
          <Segmented
            label={t('explore.hangouts')}
            value={filters.sort}
            onChange={setSort}
            items={[
              { id: 'popular', label: t('explore.sort.popular') },
              { id: 'distance', label: t('explore.sort.distance') },
              { id: 'going', label: t('explore.sort.going') },
            ]}
          />
          {filters.sort === 'distance' && near.status !== 'on' ? (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-secondary text-fg-2" aria-live="polite">
              {near.status === 'locating' ? t('common.loading') : t('explore.nearbyDenied')}
              {near.status === 'idle' ? (
                <Button variant="secondary" size="sm" onClick={near.request}>
                  {t('home.nearMe')}
                </Button>
              ) : null}
            </p>
          ) : null}
        </div>
        <Results query={hangoutQuery} empty={<EmptyState compact title={t('explore.noHangouts')} body={t('explore.noHangoutsBody')} />}>
          <ul className={cn(GRID, 'xl:grid-cols-4')}>
            {hangoutQuery.data?.pages.flatMap((p) => p.items).map((h) => (
              <li key={h.id}>
                <HangoutCard hangout={h} />
              </li>
            ))}
          </ul>
        </Results>
      </section>
    </div>
  );
}
