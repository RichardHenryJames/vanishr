'use client';

import type { City, HangoutCard as HangoutData, VenueType } from '@irl/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { LayoutList, LocateFixed, Map as MapIcon, Plus, Search, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { HangoutCard } from '@/components/cards/PlaceCards';
import { DateStrip } from '@/components/motion/DateStrip';
import { Rail } from '@/components/motion/Rail';
import { useCityOptions, useMeta } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { buildDays, todayKey } from '@/lib/dates';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { groupOfTypes, MAIN_PLACE_TYPES, PLACE_GROUPS, typePlural, type PlaceGroup } from '../content/names';
import { PreviewPager } from '../map/PreviewPager';
import { replaceUrl, useMediaQuery } from '../shared/client';
import { PlaceRow } from './PlaceRow';
import { hangoutKey, parsePlacesQuery, PLACES_PAGE_SIZE, placesHref, type PlacesInitial, type PlacesQuery } from './query';
import { placesTitle } from './title';

const MapView = dynamic(() => import('../map/MapView'), { ssr: false, loading: () => <div className="skeleton absolute inset-0 !rounded-none" /> });
const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

export function PlacesScreen({ city, cityName, initial }: { city: City; cityName: string; initial: PlacesInitial }) {
  const { t, tn, locale } = useI18n();
  const { meta } = useMeta();
  const search = useSearchParams();
  const near = useNearMe();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const query = useMemo(() => parsePlacesQuery(new URLSearchParams(search.toString()), meta.venueTypes), [search, meta.venueTypes]);
  const update = (patch: Partial<PlacesQuery>) => replaceUrl(placesHref(city.slug, { ...query, ...patch }));
  const nearest = query.sort === 'distance' && near.coords !== null;
  const sort = query.sort === 'distance' && !nearest ? 'popular' : query.sort;
  const effective = { ...query, sort };
  const key = hangoutKey(city.slug, effective).join('|');
  const today = todayKey(city.timezone);
  const dates = useMemo(() => buildDays(city.timezone, 14), [city.timezone]);
  const date = query.date && dates.includes(query.date) ? query.date : today;

  const results = useInfiniteQuery({
    queryKey: ['places', key, nearest ? near.coords : null],
    queryFn: ({ pageParam }) =>
      browserApi().hangouts.list({
        city: city.slug,
        type: query.types.length ? query.types.join(',') : undefined,
        sort,
        date: query.date,
        q: query.q,
        lat: nearest ? near.coords!.lat : undefined,
        lng: nearest ? near.coords!.lng : undefined,
        radiusKm: nearest ? 25 : undefined,
        cursor: pageParam,
        limit: PLACES_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: initial.key === key && !nearest ? { pages: [{ items: initial.items, nextCursor: initial.nextCursor }], pageParams: [undefined] } : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const items: HangoutData[] = useMemo(() => results.data?.pages.flatMap((p) => p.items) ?? [], [results.data]);
  const stale = results.isPlaceholderData;

  useEffect(() => {
    track('hangouts_view', { surface: 'places', props: { city: city.slug } });
  }, [city.slug]);

  const [selected, setSelected] = useState<string | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());
  const pick = (id: string) => {
    setSelected(id);
    if (desktop) cards.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const [fitKey, setFitKey] = useState(key);
  if (!stale && fitKey !== key) setFitKey(key);

  const mapItems = useMemo(
    () =>
      items.map((h) => {
        const type = meta.venueTypes.find((v) => v.id === h.venueType);
        const color = meta.categories.find((c) => c.id === type?.categoryId)?.color ?? null;
        return { id: h.id, lat: h.location.lat, lng: h.location.lng, title: h.name, color, icon: type?.icon ?? 'map-pin' };
      }),
    [items, meta.venueTypes, meta.categories],
  );
  const title = placesTitle(query.types, meta.venueTypes, locale, cityName, t);
  const showMap = desktop || query.view === 'map';
  const selectedPlace = selected && items.some((i) => i.id === selected) ? selected : (items[0]?.id ?? null);

  const list = (
    <div>
      {results.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
          <span className="sr-only">{t('a11y.loadingContent')}</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton aspect-[3/4] !rounded-card" />
          ))}
        </div>
      ) : results.isError && items.length === 0 ? (
        <ErrorState onRetry={() => void results.refetch()} />
      ) : items.length === 0 ? (
        sort === 'going' && !query.q ? (
          <EmptyState
            art="nobody-going"
            title={t('discovery.places.noGoing')}
            body={t('discovery.places.noGoingBody')}
            action={<Button onClick={() => update({ sort: 'popular' })}>{t('discovery.places.showPopular')}</Button>}
          />
        ) : (
          <EmptyState
            title={t('discovery.places.noResults')}
            body={t('discovery.places.noResultsBody')}
            action={
              query.q || query.types.length ? (
                <Button variant="secondary" onClick={() => update({ q: undefined, types: [] })}>
                  {t('discovery.filters.clearAll')}
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <ul key={key} className={cn('stagger grid gap-4 sm:grid-cols-2', stale && 'opacity-60 transition-opacity')} aria-busy={stale}>
          {items.map((h, i) => (
            <li
              key={h.id}
              ref={(el) => {
                if (el) cards.current.set(h.id, el);
                else cards.current.delete(h.id);
              }}
              onPointerEnter={() => desktop && setSelected(h.id)}
              className={cn('rounded-card', desktop && h.id === selected && 'ring-2 ring-accent ring-offset-2 ring-offset-bg')}
            >
              <HangoutCard hangout={h} priority={i < 2} />
            </li>
          ))}
        </ul>
      )}
      {results.hasNextPage ? (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" loading={results.isFetchingNextPage} loadingLabel={t('common.loading')} onClick={() => void results.fetchNextPage()}>
            {t('discovery.places.loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );

  const map = (
    <MapView
      items={mapItems}
      center={city.center}
      zoom={11.5}
      selectedId={selectedPlace}
      onSelect={pick}
      userLocation={near.coords}
      fitKey={fitKey}
      label={title}
      className="absolute inset-0"
    />
  );

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <header>
        <h1 className="text-headline md:text-display">{title}</h1>
        <p className="mt-1 hidden max-w-2xl text-body text-fg-2 sm:block">{t('discovery.places.subtitle')}</p>
      </header>

      <TypeChips query={query} citySlug={city.slug} onChange={(types) => update({ types })} />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <Segmented
            label={t('discovery.places.sortLabel')}
            value={query.sort}
            onChange={(next) => {
              if (next === 'distance' && !near.coords) near.request();
              update({ sort: next });
            }}
            items={[
              { id: 'popular', label: t('discovery.places.popular') },
              { id: 'distance', label: t('discovery.places.nearest') },
              { id: 'going', label: t('discovery.places.mostGoing') },
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <PlaceSearch key={query.q ?? ''} initial={query.q ?? ''} onSearch={(q) => update({ q: q || undefined })} />
          <Segmented
            label={t('discovery.places.viewLabel')}
            className="lg:hidden"
            value={query.view}
            onChange={(view) => update({ view })}
            items={[
              { id: 'list', label: <LayoutList size={18} aria-hidden="true" />, ariaLabel: t('discovery.places.list') },
              { id: 'map', label: <MapIcon size={18} aria-hidden="true" />, ariaLabel: t('discovery.places.map') },
            ]}
          />
        </div>
      </div>

      {query.sort === 'distance' && !near.coords ? (
        <p className="flex flex-wrap items-center gap-3 rounded-card bg-sunken p-3 text-secondary font-bold" aria-live="polite">
          {near.status === 'locating' ? t('discovery.filters.locating') : near.status === 'idle' ? t('discovery.places.needLocation') : t('discovery.filters.locationDenied')}
          {near.status === 'idle' ? (
            <Button size="sm" variant="secondary" onClick={near.request} leading={<LocateFixed size={14} aria-hidden="true" />}>
              {t('discovery.filters.useLocation')}
            </Button>
          ) : null}
        </p>
      ) : null}

      <div>
        <h2 className="mb-1 text-meta font-extrabold text-fg-2">{t('discovery.places.date')}</h2>
        <DateStrip
          days={dates.map((d) => ({ date: d, count: 0 }))}
          selected={date}
          onSelect={(d) => update({ date: d === today ? undefined : d })}
          timezone={city.timezone}
          label={t('discovery.places.date')}
        />
      </div>

      <p className="sr-only" role="status">
        {results.isSuccess && !stale ? tn('discovery.places.count', items.length) : ''}
      </p>

      {desktop ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-6">
          {list}
          <div className="sticky top-20 h-[calc(100dvh-6rem)] overflow-hidden rounded-xl">{showMap ? map : null}</div>
        </div>
      ) : query.view === 'map' ? (
        <div className="-mx-4 md:mx-0">
          <div className="relative h-[60dvh] overflow-hidden md:rounded-xl">{map}</div>
          {items.length > 0 ? (
            <PreviewPager
              className="-mt-16 relative z-10"
              label={t('discovery.map.previews')}
              selectedId={selectedPlace}
              onSelect={setSelected}
              items={items.map((h) => ({ id: h.id, node: <PlaceRow place={h} /> }))}
            />
          ) : (
            <div className="px-4">{list}</div>
          )}
          {results.hasNextPage ? (
            <div className="mt-2 flex justify-center">
              <Button variant="ghost" size="sm" loading={results.isFetchingNextPage} onClick={() => void results.fetchNextPage()} leading={<Plus size={14} aria-hidden="true" />}>
                {t('discovery.places.loadMore')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        list
      )}
    </div>
  );
}

function PlaceSearch({ initial, onSearch }: { initial: string; onSearch: (q: string) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState(initial);
  const submit = useRef(onSearch);
  useEffect(() => {
    submit.current = onSearch;
  }, [onSearch]);
  useEffect(() => {
    if (value.trim() === initial) return;
    const id = setTimeout(() => submit.current(value.trim()), 350);
    return () => clearTimeout(id);
  }, [value, initial]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(value.trim());
  };

  return (
    <form role="search" onSubmit={onSubmit} className="relative min-w-0 flex-1 md:w-72">
      <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-fg-3" />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={t('discovery.places.search')}
        placeholder={t('discovery.places.searchPlaceholder')}
        maxLength={80}
        enterKeyHint="search"
        className="min-h-11 w-full rounded-full border border-transparent bg-sunken ps-10 pe-10 text-secondary font-semibold placeholder:text-fg-3 focus-visible:border-fg focus-visible:bg-raised [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button type="button" aria-label={t('discovery.search.clear')} onClick={() => { setValue(''); onSearch(''); }} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-fg-2 hover:bg-line">
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </form>
  );
}

function TypeChips({ query, citySlug, onChange }: { query: PlacesQuery; citySlug: string; onChange: (types: string[]) => void }) {
  const { t, locale } = useI18n();
  const { venueTypes } = useCityOptions(citySlug, query.types);
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const byId = new Map(venueTypes.map((v) => [v.id, v]));
  const main = MAIN_PLACE_TYPES.map((id) => byId.get(id)).filter((v): v is VenueType => v !== undefined);
  const group = groupOfTypes(query.types);
  const single = query.types.length === 1 ? query.types[0]! : null;
  const extra = single && !main.some((v) => v.id === single) ? byId.get(single) : undefined;
  const chips = extra ? [extra, ...main] : main;
  const label = (v: VenueType) => typePlural(v.id, locale, v.names[locale]);

  return (
    <>
      <Rail label={t('discovery.places.typeLabel')} gap={8} stagger={false}>
        <Chip mode="single" selected={query.types.length === 0} onSelectedChange={() => onChange([])}>
          {t('discovery.places.allTypes')}
        </Chip>
        {(Object.keys(PLACE_GROUPS) as PlaceGroup[])
          .filter((g) => group === g || PLACE_GROUPS[g].types.some((id) => byId.has(id)))
          .map((g) => (
            <Chip key={g} mode="single" selected={group === g} icon={<ApiIcon name={PLACE_GROUPS[g].icon} size={16} />} onSelectedChange={(on) => onChange(on ? PLACE_GROUPS[g].types : [])}>
              {PLACE_GROUPS[g].label[locale]}
            </Chip>
          ))}
        {chips.map((v) => (
          <Chip key={v.id} mode="single" selected={single === v.id} icon={<ApiIcon name={v.icon} size={16} />} onSelectedChange={(on) => onChange(on ? [v.id] : [])}>
            {label(v)}
          </Chip>
        ))}
        {venueTypes.length > 0 ? (
          <Chip
            selected={false}
            icon={<Plus size={16} aria-hidden="true" />}
            onSelectedChange={() => {
              setOpened(true);
              setOpen(true);
            }}
          >
            {t('discovery.places.moreTypes')}
          </Chip>
        ) : null}
      </Rail>
      {opened ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={t('discovery.places.chooseType')} snapPoints={[0.7, 0.92]} initialSnap={0}>
          <ul className="stagger grid grid-cols-2 gap-2 pb-2">
            {venueTypes.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  aria-current={single === v.id ? 'true' : undefined}
                  onClick={() => {
                    onChange([v.id]);
                    setOpen(false);
                  }}
                  className={cn('press flex min-h-14 w-full items-center gap-2 rounded-card px-3 text-start text-meta font-extrabold', single === v.id ? 'bg-accent text-on-accent' : 'bg-sunken hover:bg-line')}
                >
                  <ApiIcon name={v.icon} size={18} />
                  {label(v)}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}
