'use client';

import type { City, SearchResults } from '@irl/shared';
import { Building2, ChevronRight, History, MapPinned, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { VenueCard } from '@/components/cards/PlaceCards';
import { CommunityCard, UserRow } from '@/components/cards/SocialCards';
import { useCityOptions, useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { StatusBadge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Tabs } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { routes } from '@/lib/routes';
import { cityLabel, MAIN_PLACE_TYPES, typePlural } from '../content/names';
import { activeFilterCount, filtersHref, parseFilters, type DiscoveryFilters } from '../filters';
import { EventResults, useEventResults } from '../shared/EventResults';
import { FilterBar } from '../shared/FilterBar';
import { replaceUrl } from '../shared/client';
import { SearchBox, useRecentSearches } from './SearchBox';
import { searchHref } from './suggest';

export const SEARCH_TABS = ['all', 'events', 'places', 'communities', 'people', 'organisers', 'areas'] as const;
export type SearchTab = (typeof SEARCH_TABS)[number];

const GRID = 'stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3';
const ROWS = 'stagger divide-y divide-line rounded-card bg-raised px-4 shadow-card';

const TRY_EN = ['Live music', 'Comedy', 'Cafe', 'Park', 'Brewery', 'Museum'];
const TRY_HI = ['लाइव म्यूज़िक', 'कॉमेडी', 'कैफ़े', 'पार्क', 'ब्रुअरी', 'संग्रहालय'];

export function SearchScreen({ city, query, results }: { city: City; query: string; results: SearchResults | null }) {
  const { t, tn, locale } = useI18n();
  const search = useSearchParams();
  const { meta, cities } = useMeta();
  const requested = search.get('tab');
  const tab: SearchTab = SEARCH_TABS.includes(requested as SearchTab) ? (requested as SearchTab) : 'all';
  const categoryIds = useMemo(() => meta.categories.map((c) => c.id), [meta.categories]);
  const filters = parseFilters(new URLSearchParams(search.toString()), categoryIds);
  const extra = { tab: tab === 'all' ? undefined : tab };
  const setTab = (next: SearchTab) => replaceUrl(filtersHref('/search', { ...filters, q: query }, { tab: next === 'all' ? undefined : next }));
  const setFilters = (next: DiscoveryFilters) => replaceUrl(filtersHref('/search', { ...next, q: query }, extra));
  const cityName = cityLabel(city, locale);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <h1 className={query ? 'sr-only' : 'mb-3 text-headline md:text-display'}>{query ? t('discovery.search.resultsTitle', { query }) : t('discovery.search.title')}</h1>
        <SearchBox key={query} initial={query} autoFocus={!query} />
      </header>

      {!query ? <SearchStart cityName={cityName} citySlug={city.slug} /> : null}

      {query && results ? (
        <Results
          query={query}
          results={results}
          tab={tab}
          onTab={setTab}
          filters={filters}
          onFilters={setFilters}
          city={city}
          cityFor={(slug) => {
            const c = cities.find((x) => x.slug === slug);
            return c ? cityLabel(c, locale) : slug;
          }}
          t={t}
          tn={tn}
        />
      ) : null}
    </div>
  );
}

function SearchStart({ cityName, citySlug }: { cityName: string; citySlug: string }) {
  const { t, locale } = useI18n();
  const { categories, venueTypes } = useCityOptions(citySlug);
  const localName = useLocalName();
  const recent = useRecentSearches();
  const examples = locale === 'hi' ? TRY_HI : TRY_EN;

  return (
    <div className="flex flex-col gap-8">
      {recent.list.length > 0 ? (
        <section aria-labelledby="recent-title">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="recent-title" className="text-subsection">
              {t('discovery.search.recent')}
            </h2>
            <button type="button" onClick={recent.clear} className="min-h-11 rounded-control px-2 text-meta font-extrabold text-fg-2 hover:bg-sunken">
              {t('discovery.search.clearRecent')}
            </button>
          </div>
          <ul className="stagger flex flex-wrap gap-2">
            {recent.list.map((q) => (
              <li key={q} className="flex items-center rounded-full bg-raised shadow-card">
                <Link href={searchHref(q)} className="press flex min-h-11 items-center gap-2 ps-4 pe-1 text-meta font-extrabold">
                  <History size={15} aria-hidden="true" className="text-fg-3" />
                  {q}
                </Link>
                <button type="button" aria-label={t('discovery.search.removeRecent', { query: q })} onClick={() => recent.remove(q)} className="flex h-11 w-10 items-center justify-center rounded-full text-fg-3 hover:text-fg">
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="try-title">
        <h2 id="try-title" className="mb-1 text-subsection">
          {t('discovery.search.tryThese')}
        </h2>
        <p className="mb-3 text-secondary text-fg-2">{t('discovery.search.startBody')}</p>
        <ul className="stagger flex flex-wrap gap-2">
          {examples.map((q) => (
            <li key={q}>
              <Link href={searchHref(q)} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-soft px-4 text-meta font-extrabold">
                <Sparkles size={14} aria-hidden="true" />
                {q}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {categories.length > 0 ? (
        <section>
          <SectionHeader title={t('discovery.city.categories')} />
          <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={`/${citySlug}/events/c/${c.id}`} className="press flex min-h-20 flex-col justify-between gap-2 rounded-card bg-raised p-3 shadow-card hover:bg-sunken">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: `color-mix(in oklab, ${c.color} 22%, transparent)` }}>
                    <ApiIcon name={c.icon} size={18} />
                  </span>
                  <span className="text-meta font-extrabold">{localName(c.names)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {venueTypes.length > 0 ? (
        <section>
          <SectionHeader title={t('discovery.explore.popularTypes')} subtitle={cityName} />
          <ul className="flex flex-wrap gap-2">
            {MAIN_PLACE_TYPES.map((id) => venueTypes.find((v) => v.id === id))
              .filter((v) => v !== undefined)
              .map((v) => (
                <li key={v.id}>
                  <Link href={`/${citySlug}/places?type=${v.id}`} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-raised px-4 text-meta font-extrabold shadow-card hover:bg-sunken">
                    <ApiIcon name={v.icon} size={16} />
                    {typePlural(v.id, locale, v.names[locale])}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

interface ResultsProps {
  query: string;
  results: SearchResults;
  tab: SearchTab;
  onTab: (tab: SearchTab) => void;
  filters: DiscoveryFilters;
  onFilters: (filters: DiscoveryFilters) => void;
  city: City;
  cityFor: (slug: string) => string;
  t: ReturnType<typeof useI18n>['t'];
  tn: ReturnType<typeof useI18n>['tn'];
}

function EventsTab({ query, results, filters, onFilters, city }: Pick<ResultsProps, 'query' | 'results' | 'filters' | 'onFilters' | 'city'>) {
  const { t } = useI18n();
  const filtered = activeFilterCount(filters) > 0 || Boolean(filters.sort);
  const list = useEventResults(city.slug, city.timezone, { ...filters, q: query });
  return (
    <div className="flex flex-col gap-4">
      <FilterBar filters={filters} onChange={onFilters} citySlug={city.slug} timezone={city.timezone} currency={city.currency} />
      <EventResults
        query={list}
        empty={
          <EmptyState
            art="no-events"
            title={t('discovery.events.none')}
            body={filtered ? t('discovery.events.noneBody') : t('discovery.search.noTab', { query: results.query })}
          />
        }
      />
    </div>
  );
}

function Results({ query, results, tab, onTab, filters, onFilters, city, cityFor, t, tn }: ResultsProps) {
  const { events, venues, communities, users, organizers, locations } = results;
  const counts: Record<SearchTab, number> = {
    all: events.length + venues.length + communities.length + users.length + organizers.length + locations.length,
    events: events.length,
    places: venues.length,
    communities: communities.length,
    people: users.length,
    organisers: organizers.length,
    areas: locations.length,
  };

  const nothing = <EmptyState compact title={t('discovery.search.noTab', { query })} />;

  const eventsList = (
    <ul className="stagger grid grid-cols-1 gap-3 md:grid-cols-2">
      {events.map((e) => (
        <li key={e.id}>
          <EventCard event={e} variant="compact" />
        </li>
      ))}
    </ul>
  );
  const placesList = (
    <ul className={GRID}>
      {venues.map((v) => (
        <li key={v.id}>
          <VenueCard venue={v} />
        </li>
      ))}
    </ul>
  );
  const communityList = (
    <ul className={GRID}>
      {communities.map((c) => (
        <li key={c.id}>
          <CommunityCard community={c} />
        </li>
      ))}
    </ul>
  );
  const peopleList = (
    <ul className={ROWS}>
      {users.map((u) => (
        <li key={u.id}>
          <UserRow user={u} />
        </li>
      ))}
    </ul>
  );
  const organiserList = (
    <ul className={ROWS}>
      {organizers.map((o) => {
        const href = routes.organizer(o.slug);
        return (
          <li key={o.id} className="relative flex min-h-14 items-center gap-3 py-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken">
              <Building2 size={18} aria-hidden="true" />
            </span>
            {href ? (
              <Link href={href} className="stretched min-w-0 flex-1 truncate text-body font-bold">
                {o.name}
              </Link>
            ) : (
              <span className="min-w-0 flex-1 truncate text-body font-bold">{o.name}</span>
            )}
            {o.verified ? <StatusBadge kind="verified" /> : null}
          </li>
        );
      })}
    </ul>
  );
  const areaList = (
    <ul className={ROWS}>
      {locations.map((l) => (
        <li key={`${l.citySlug}-${l.name}`}>
          <Link href={`/${l.citySlug}/places?q=${encodeURIComponent(l.name)}`} className="press flex min-h-14 items-center gap-3 py-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft">
              <MapPinned size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-bold">{l.name}</span>
              <span className="block text-caption text-fg-2">
                {cityFor(l.citySlug)} · {tn('explore.areaPlaces', l.venueCount)}
              </span>
            </span>
            <ChevronRight size={18} aria-hidden="true" className="text-fg-3 rtl:rotate-180" />
          </Link>
        </li>
      ))}
    </ul>
  );

  const section = (key: SearchTab, title: string, list: ReactNode, limit: number) =>
    counts[key] > 0 ? (
      <section>
        <SectionHeader
          title={title}
          action={
            counts[key] >= limit ? (
              <button type="button" onClick={() => onTab(key)} className="min-h-11 rounded-control px-2 text-meta font-extrabold hover:bg-sunken">
                {t('discovery.search.seeAllTab', { kind: title })}
              </button>
            ) : undefined
          }
        />
        {list}
      </section>
    ) : null;

  const all =
    counts.all === 0 ? (
      <EmptyState
        title={t('discovery.search.noResults', { query })}
        body={t('discovery.search.noResultsBody')}
        action={<LinkButton href={`/${city.slug}/places`}>{t('discovery.city.placesCta')}</LinkButton>}
      />
    ) : (
      <div className="flex flex-col gap-8">
        {section('events', t('discovery.search.tabs.events'), eventsList, 5)}
        {section('places', t('discovery.search.tabs.places'), placesList, 5)}
        {section('communities', t('discovery.search.tabs.communities'), communityList, 5)}
        {section('people', t('discovery.search.tabs.people'), peopleList, 5)}
        {section('organisers', t('discovery.search.tabs.organisers'), organiserList, 5)}
        {section('areas', t('discovery.search.tabs.areas'), areaList, 5)}
      </div>
    );

  const label = (key: SearchTab) => (
    <>
      {t(`discovery.search.tabs.${key}`)}
      {key !== 'all' && counts[key] > 0 ? <span className="ms-1.5 rounded-full bg-sunken px-1.5 text-caption tabular">{counts[key]}</span> : null}
    </>
  );

  const panels: Record<SearchTab, ReactNode> = {
    all,
    events: <EventsTab query={query} results={results} filters={filters} onFilters={onFilters} city={city} />,
    places: venues.length ? placesList : nothing,
    communities: communities.length ? communityList : nothing,
    people: users.length ? peopleList : nothing,
    organisers: organizers.length ? organiserList : nothing,
    areas: locations.length ? areaList : nothing,
  };

  return (
    <>
      <p role="status" className="sr-only">
        {tn('discovery.search.announce', counts.all, { query })}
      </p>
      <Tabs
        label={t('discovery.search.tabsLabel')}
        value={tab}
        onChange={onTab}
        className="[&_[role=tablist]]:no-scrollbar [&_[role=tablist]]:overflow-x-auto [&_[role=tablist]]:whitespace-nowrap"
        items={SEARCH_TABS.map((key) => ({ id: key, label: label(key), panel: panels[key] }))}
      />
    </>
  );
}
