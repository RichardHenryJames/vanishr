'use client';

import type { City, CommunitySummary, HangoutCard as HangoutData, Page } from '@irl/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { ArrowRight, Map as MapIcon, Plus } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { HangoutCard } from '@/components/cards/PlaceCards';
import { CommunityCard } from '@/components/cards/SocialCards';
import { Rail } from '@/components/motion/Rail';
import { useMeta } from '@/components/providers/MetaProvider';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { Tabs } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { cityLabel, MAIN_PLACE_TYPES, typePlural } from '../content/names';
import { filtersHref, needsLocation, parseFilters, type DiscoveryFilters } from '../filters';
import { SearchBox } from '../search/SearchBox';
import { EventResults, useEventResults, type EventsInitial } from '../shared/EventResults';
import { FilterBar } from '../shared/FilterBar';
import { replaceUrl } from '../shared/client';

export const EXPLORE_TABS = ['events', 'places', 'communities'] as const;
export type ExploreTab = (typeof EXPLORE_TABS)[number];
const GRID = 'stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

function PlacesTab({ city, filters }: { city: City; filters: DiscoveryFilters }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const near = useNearMe();
  const coords = needsLocation(filters) ? near.coords : null;
  const query = useInfiniteQuery({
    queryKey: ['explore-places', city.slug, filters.category ?? '', filters.km ?? '', coords],
    queryFn: ({ pageParam }) =>
      browserApi().hangouts.list({
        city: city.slug,
        category: filters.category,
        sort: coords ? 'distance' : 'popular',
        lat: coords?.lat,
        lng: coords?.lng,
        radiusKm: coords && filters.km ? Number(filters.km) : undefined,
        cursor: pageParam,
        limit: 12,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: Page<HangoutData>) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const places = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Rail label={t('discovery.places.typeLabel')} gap={8} stagger={false}>
        {MAIN_PLACE_TYPES.map((id) => meta.venueTypes.find((v) => v.id === id))
          .filter((v) => v !== undefined)
          .map((v) => (
            <Link key={v.id} href={`/${city.slug}/places?type=${v.id}`} className="press inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-raised px-4 text-meta font-extrabold shadow-card hover:bg-sunken">
              <ApiIcon name={v.icon} size={16} />
              {typePlural(v.id, locale, v.names[locale])}
            </Link>
          ))}
      </Rail>
      {query.isPending ? (
        <div className={GRID} aria-busy="true">
          <span className="sr-only">{t('a11y.loadingContent')}</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton aspect-[3/4] !rounded-card" />
          ))}
        </div>
      ) : query.isError && places.length === 0 ? (
        <ErrorState compact onRetry={() => void query.refetch()} />
      ) : places.length === 0 ? (
        <EmptyState compact title={t('explore.noHangouts')} body={t('explore.noHangoutsBody')} />
      ) : (
        <ul className={GRID}>
          {places.map((p) => (
            <li key={p.id}>
              <HangoutCard hangout={p} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {query.hasNextPage ? (
          <Button variant="secondary" loading={query.isFetchingNextPage} loadingLabel={t('common.loading')} onClick={() => void query.fetchNextPage()}>
            {t('discovery.explore.loadMore')}
          </Button>
        ) : null}
        <LinkButton href={filtersHref(`/${city.slug}/places`, {})} variant="ghost" trailing={<ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />}>
          {t('discovery.city.placesCta')}
        </LinkButton>
      </div>
    </div>
  );
}

function CommunitiesTab({ city, filters }: { city: City; filters: DiscoveryFilters }) {
  const { t } = useI18n();
  const query = useInfiniteQuery({
    queryKey: ['explore-communities', city.slug, filters.category ?? ''],
    queryFn: ({ pageParam }) => browserApi().communities.list({ city: city.slug, category: filters.category, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: Page<CommunitySummary>) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const communities = query.data?.pages.flatMap((p) => p.items) ?? [];
  const start = (
    <LinkButton href="/create?type=community" variant="secondary" leading={<Plus size={18} aria-hidden="true" />}>
      {t('discovery.explore.startCommunity')}
    </LinkButton>
  );

  if (query.isPending) {
    return (
      <div className={GRID} aria-busy="true">
        <span className="sr-only">{t('a11y.loadingContent')}</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton aspect-[4/3] !rounded-card" />
        ))}
      </div>
    );
  }
  if (query.isError && communities.length === 0) return <ErrorState compact onRetry={() => void query.refetch()} />;
  if (communities.length === 0) return <EmptyState art="no-communities" title={t('discovery.explore.noCommunities')} body={t('discovery.explore.noCommunitiesBody')} action={start} />;
  return (
    <div className="flex flex-col gap-5">
      <ul className={GRID}>
        {communities.map((c) => (
          <li key={c.id}>
            <CommunityCard community={c} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-center gap-3">
        {query.hasNextPage ? (
          <Button variant="secondary" loading={query.isFetchingNextPage} loadingLabel={t('common.loading')} onClick={() => void query.fetchNextPage()}>
            {t('discovery.explore.loadMore')}
          </Button>
        ) : null}
        {start}
      </div>
    </div>
  );
}

/** Browse everything in the city: events (with filters), places and communities, with the state kept in the URL. */
export function ExploreScreen({ city, initial }: { city: City; initial: EventsInitial }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const search = useSearchParams();
  const categoryIds = useMemo(() => meta.categories.map((c) => c.id), [meta.categories]);
  const filters = parseFilters(new URLSearchParams(search.toString()), categoryIds);
  const requested = search.get('tab');
  const tab: ExploreTab = EXPLORE_TABS.includes(requested as ExploreTab) ? (requested as ExploreTab) : 'events';
  const go = (next: DiscoveryFilters, nextTab: ExploreTab = tab) => replaceUrl(filtersHref('/explore', next, { tab: nextTab === 'events' ? undefined : nextTab }));
  const events = useEventResults(city.slug, city.timezone, filters, initial);
  const cityName = cityLabel(city, locale);
  const filtered = Object.keys(filters).length > 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-headline md:text-display">{t('discovery.explore.title')}</h1>
            <p className="mt-1 text-body text-fg-2">{t('discovery.explore.subtitle', { city: cityName })}</p>
          </div>
          <LinkButton href={filtersHref('/map', filters)} variant="inverse" leading={<MapIcon size={18} aria-hidden="true" />}>
            {t('discovery.explore.openMap')}
          </LinkButton>
        </div>
        <SearchBox />
      </header>

      <Tabs
        label={t('discovery.explore.tabsLabel')}
        value={tab}
        onChange={(next) => go(filters, next)}
        items={[
          {
            id: 'events',
            label: t('discovery.explore.tabEvents'),
            panel: (
              <div className="flex flex-col gap-4">
                <FilterBar filters={filters} onChange={(next) => go(next)} timezone={city.timezone} currency={city.currency} />
                <EventResults
                  query={events}
                  empty={
                    <EmptyState
                      art="no-events"
                      title={t('discovery.events.none')}
                      body={t('discovery.events.noneBody')}
                      action={
                        <div className="flex flex-wrap justify-center gap-2">
                          {filtered ? (
                            <Button variant="secondary" onClick={() => go({})}>
                              {t('discovery.filters.clearAll')}
                            </Button>
                          ) : null}
                          <Button onClick={() => go(filters, 'places')}>{t('discovery.city.placesCta')}</Button>
                        </div>
                      }
                    />
                  }
                />
              </div>
            ),
          },
          {
            id: 'places',
            label: t('discovery.explore.tabPlaces'),
            panel: (
              <div className="flex flex-col gap-4">
                <FilterBar filters={filters} onChange={(next) => go(next)} timezone={city.timezone} currency={city.currency} show={{ when: false, category: true, distance: true }} />
                <PlacesTab city={city} filters={filters} />
              </div>
            ),
          },
          {
            id: 'communities',
            label: t('discovery.explore.tabCommunities'),
            panel: (
              <div className="flex flex-col gap-4">
                <CommunitiesTab city={city} filters={filters} />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
