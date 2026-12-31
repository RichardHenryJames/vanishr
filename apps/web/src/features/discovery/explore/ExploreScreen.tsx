'use client';

import type { City, CommunitySummary, Page } from '@irl/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { ArrowRight, Loader2, LocateFixed, Map as MapIcon, Plus } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { CommunityCard } from '@/components/cards/SocialCards';
import { Rail } from '@/components/motion/Rail';
import { useCityOptions, useMeta } from '@/components/providers/MetaProvider';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { Tabs } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { cityLabel, MAIN_PLACE_TYPES, typePlural } from '../content/names';
import { filtersHref, parseFilters, type DiscoveryFilters } from '../filters';
import { CategoryTiles } from '../home/CategoryTiles';
import { EventResults, useEventResults, type EventsInitial } from '../shared/EventResults';
import { FilterBar } from '../shared/FilterBar';
import { PlaceShowcase, type ShowcaseInitial } from '../shared/PlaceShowcase';
import { replaceUrl } from '../shared/client';

export const EXPLORE_TABS = ['places', 'events', 'communities'] as const;
export type ExploreTab = (typeof EXPLORE_TABS)[number];
const GRID = 'stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

/** Places unless the address asks for something dated. */
export const defaultTab = (filters: DiscoveryFilters): ExploreTab => (filters.when || filters.from || filters.to || filters.price ? 'events' : 'places');

function PlacesTab({ city, filters, initial, visit, onSeeEvents }: { city: City; filters: DiscoveryFilters; initial?: ShowcaseInitial; visit?: number; onSeeEvents: () => void }) {
  const { t, locale } = useI18n();
  const { venueTypes } = useCityOptions(city.slug);
  const near = useNearMe();
  const [type, setType] = useState<string>();
  const types = filters.category
    ? venueTypes.filter((v) => v.categoryId === filters.category)
    : MAIN_PLACE_TYPES.map((id) => venueTypes.find((v) => v.id === id)).filter((v) => v !== undefined);
  const chip = (on: boolean) => cn('press inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-meta font-extrabold', on ? 'bg-inverse text-inverse-fg' : 'bg-raised shadow-card hover:bg-sunken');
  const nearOn = near.status === 'on';

  return (
    <div className="flex flex-col gap-4">
      <Rail label={t('discovery.places.typeLabel')} gap={8} stagger={false}>
        <button type="button" aria-pressed={nearOn} disabled={near.status === 'locating'} onClick={nearOn ? near.clear : near.request} className={cn(chip(false), nearOn && '!bg-accent !text-on-accent', 'disabled:opacity-60')}>
          {near.status === 'locating' ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <LocateFixed size={16} aria-hidden="true" />}
          {t('home.nearMe')}
        </button>
        {types.length > 1 ? (
          <button type="button" aria-pressed={!type} onClick={() => setType(undefined)} className={chip(!type)}>
            {t('discovery.explore.allTypes')}
          </button>
        ) : null}
        {types.length > 1
          ? types.map((v) => (
              <button key={v.id} type="button" aria-pressed={type === v.id} onClick={() => setType(v.id)} className={chip(type === v.id)}>
                <ApiIcon name={v.icon} size={16} />
                {typePlural(v.id, locale, v.names[locale])}
              </button>
            ))
          : null}
      </Rail>
      {near.status === 'denied' || near.status === 'unavailable' ? <p className="text-caption text-fg-2">{t('home.nearMeDenied')}</p> : null}
      <PlaceShowcase
        query={{ city: city.slug, category: filters.category, type, lat: near.coords?.lat, lng: near.coords?.lng, radiusKm: near.coords && filters.km ? Number(filters.km) : undefined }}
        initial={!type && !near.coords ? initial : undefined}
        visit={visit}
        empty={
          <EmptyState
            compact
            title={t('discovery.explore.noPlaces')}
            body={t('discovery.explore.noPlacesBody')}
            action={
              <Button variant="secondary" onClick={onSeeEvents}>
                {t('discovery.explore.seeEvents')}
              </Button>
            }
          />
        }
      />
      <LinkButton href={filtersHref(`/${city.slug}/places`, {})} variant="ghost" className="self-center" trailing={<ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />}>
        {t('discovery.city.placesCta')}
      </LinkButton>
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

/** Browse everything in the city by interest: places (photo first), events and communities, with the state kept in the URL. */
export function ExploreScreen({ city, initial, places, visit }: { city: City; initial: EventsInitial; places?: ShowcaseInitial & { category?: string }; visit?: number }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const search = useSearchParams();
  const categoryIds = useMemo(() => meta.categories.map((c) => c.id), [meta.categories]);
  const filters = parseFilters(new URLSearchParams(search.toString()), categoryIds);
  const requested = search.get('tab');
  const tab: ExploreTab = EXPLORE_TABS.includes(requested as ExploreTab) ? (requested as ExploreTab) : defaultTab(filters);
  const go = (next: DiscoveryFilters, nextTab: ExploreTab = tab) => replaceUrl(filtersHref('/explore', next, { tab: nextTab === defaultTab(next) ? undefined : nextTab }));
  const events = useEventResults(city.slug, city.timezone, filters, initial);
  const cityName = cityLabel(city, locale);
  const filtered = Object.keys(filters).length > 0;
  const options = useCityOptions(city.slug, [filters.category]);
  const chips = options.categories.map((c) => ({ id: c.id, name: c.names[locale], color: c.color, icon: c.icon }));
  const noMatch = (
    <EmptyState
      art="no-events"
      title={t('discovery.events.none')}
      body={t('discovery.events.noneBody')}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {filtered ? (
            <Button variant="secondary" onClick={() => go({}, 'events')}>
              {t('discovery.filters.clearAll')}
            </Button>
          ) : null}
          <Button onClick={() => go({ category: filters.category }, 'places')}>{t('discovery.city.placesCta')}</Button>
        </div>
      }
    />
  );

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <header className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-headline md:text-display">{t('discovery.explore.title')}</h1>
          <p className="mt-1 hidden text-body text-fg-2 sm:block">{t('discovery.explore.subtitle', { city: cityName })}</p>
        </div>
        <Link href={filtersHref('/map', filters)} aria-label={t('discovery.explore.openMap')} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-inverse text-inverse-fg sm:hidden">
          <MapIcon size={20} aria-hidden="true" />
        </Link>
        <div className="hidden shrink-0 sm:block">
          <LinkButton href={filtersHref('/map', filters)} variant="inverse" leading={<MapIcon size={18} aria-hidden="true" />}>
            {t('discovery.explore.openMap')}
          </LinkButton>
        </div>
      </header>

      <CategoryTiles items={chips} selected={filters.category} onSelect={(category) => go({ ...filters, category })} />

      <Tabs
        label={t('discovery.explore.tabsLabel')}
        value={tab}
        onChange={(next) => go(filters, next)}
        items={[
          {
            id: 'places',
            label: t('discovery.explore.tabPlaces'),
            panel: (
              <PlacesTab
                key={filters.category ?? ''}
                city={city}
                filters={filters}
                initial={places && places.category === filters.category ? places : undefined}
                visit={visit}
                onSeeEvents={() => go(filters, 'events')}
              />
            ),
          },
          {
            id: 'events',
            label: t('discovery.explore.tabEvents'),
            panel: (
              <div className="flex flex-col gap-4">
                <FilterBar filters={filters} onChange={(next) => go(next)} citySlug={city.slug} timezone={city.timezone} currency={city.currency} show={{ price: true, distance: true, sort: true }} />
                <EventResults query={events} empty={noMatch} />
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
