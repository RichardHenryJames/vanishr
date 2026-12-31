'use client';

import { formatEventWhen, type City, type MapPin as Pin, type MetaResponse, type VenueSummary } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarRange, ChevronRight, IndianRupee, LayoutList, LocateFixed, Map as MapIcon, RotateCw, Search, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { useCityOptions, useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { useNearMe } from '@/lib/hooks/useNearMe';
import { PlaceRow } from '../places/PlaceRow';
import { replaceUrl, useMediaQuery } from '../shared/client';
import { DateRangeForm, PriceOptions, priceLabel, rangeLabel } from '../shared/FilterBar';
import { filtersHref, parseFilters, patchFilters, toEventQuery, WHEN_FILTERS, type DiscoveryFilters } from '../filters';
import { bboxParam, boundsAround, type Bounds } from './cluster';
import type { MapCameraView, MapController, MapItem } from './MapView';
import { PreviewPager } from './PreviewPager';
import type { MapStart } from './start';

const MapView = dynamic(() => import('./MapView'), { ssr: false, loading: () => <div className="skeleton absolute inset-0 !rounded-none" /> });
const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

type Layer = 'events' | 'places';

function eventColor(pin: Pin, meta: MetaResponse) {
  return pin.color || meta.categories.find((c) => c.id === pin.categoryId)?.color || null;
}

function EventPreview({ pin, city }: { pin: Pin; city: City }) {
  const { locale, t } = useI18n();
  const { meta } = useMeta();
  const category = meta.categories.find((c) => c.id === pin.categoryId);
  return (
    <article data-vt-card className="press-within relative flex h-full items-center gap-3 rounded-card bg-raised p-2.5 shadow-raised">
      <Img
        image={pin.coverUrl ? { id: pin.id, urls: { sm: pin.coverUrl, md: pin.coverUrl, lg: pin.coverUrl }, width: 480, height: 480, color: null, alt: null, attribution: null } : null}
        sizes="96px"
        ratio={1}
        vtCover
        className="w-[76px] shrink-0 rounded-control"
        fallback={<PlaceArt seed={pin.id} icon={category?.icon} color={eventColor(pin, meta)} className="absolute inset-0" />}
      />
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-subsection leading-snug">
          <TransitionLink href={`/${pin.citySlug}/events/${pin.slug}`} sharedId={pin.id} className="stretched" aria-label={t('cards.viewEvent', { title: pin.title })}>
            {pin.title}
          </TransitionLink>
        </h3>
        {pin.startsAt ? <p className="truncate text-meta text-fg-2">{formatEventWhen(pin.startsAt, city.timezone, locale)}</p> : null}
        {pin.isFree || pin.startsAt ? <p className="text-meta font-extrabold">{pin.priceLabel}</p> : null}
      </div>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-3 rtl:rotate-180" />
    </article>
  );
}

function Chip({ active, onClick, children, icon, popup }: { active: boolean; onClick: () => void; children: ReactNode; icon?: ReactNode; popup?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={popup ? undefined : active}
      aria-haspopup={popup ? 'dialog' : undefined}
      onClick={onClick}
      className={cn('press inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-meta font-extrabold shadow-raised transition-colors', active ? 'bg-accent text-on-accent' : 'bg-raised text-fg hover:bg-sunken')}
    >
      {icon}
      {children}
    </button>
  );
}

export function MapScreen({ city, cityName, start }: { city: City; cityName: string; start: MapStart }) {
  const { t, tn, locale } = useI18n();
  const { meta } = useMeta();
  const localName = useLocalName();
  const search = useSearchParams();
  const near = useNearMe();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const categoryIds = useMemo(() => meta.categories.map((c) => c.id), [meta.categories]);
  const filters = parseFilters(new URLSearchParams(search.toString()), categoryIds);
  const { categories } = useCityOptions(city.slug, [filters.category]);
  // Converted here: the React Compiler gives up on the memoised callbacks if `filters` is passed to a function after them.
  const { when, from, to, free, priceMax } = toEventQuery(filters, { city: city.slug, timezone: city.timezone });
  // A layer in the URL is the visitor's choice. Without one, the first answer decides: no events here means show places.
  const param = search.get('layer');
  const chosenLayer: Layer | undefined = param === 'places' || param === 'events' ? param : undefined;
  const [autoLayer, setAutoLayer] = useState<Layer | null>(null);
  const layer: Layer = chosenLayer ?? autoLayer ?? 'events';
  const view = search.get('view') === 'list' ? 'list' : 'map';
  const controller = useRef<MapController>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [area, setArea] = useState<Bounds>(() => boundsAround(start.center, city.radiusKm / 2));
  const [pending, setPending] = useState<Bounds | null>(null);
  const [panel, setPanel] = useState<'dates' | 'price' | null>(null);
  const [panelUsed, setPanelUsed] = useState(false);
  const measured = useRef(false);
  const centred = useRef(false);

  useEffect(() => {
    track('map_opened', { surface: 'map', props: { city: city.slug } });
  }, [city.slug]);

  const url = useCallback(
    (next: DiscoveryFilters, extra: { layer?: Layer; view?: 'list' | 'map'; at?: string; z?: string } = {}) => {
      const current = new URLSearchParams(window.location.search);
      const value = {
        layer: extra.layer ?? chosenLayer,
        view: extra.view ?? view,
        at: extra.at ?? current.get('at') ?? undefined,
        z: extra.z ?? current.get('z') ?? undefined,
      };
      return filtersHref('/map', next, { layer: value.layer, view: value.view === 'list' ? 'list' : undefined, at: value.at, z: value.z });
    },
    [chosenLayer, view],
  );
  const set = (patch: Partial<DiscoveryFilters>) => replaceUrl(url(patchFilters(filters, patch)));
  const openPanel = (next: 'dates' | 'price') => {
    setPanelUsed(true);
    setPanel(next);
  };

  const onMove = useCallback(
    (camera: MapCameraView, byUser: boolean) => {
      if (!measured.current) {
        measured.current = true;
        setArea(camera.bounds);
        return;
      }
      if (byUser) {
        setPending(camera.bounds);
        replaceUrl(url(parseFilters(new URLSearchParams(window.location.search)), { at: `${camera.lat.toFixed(5)},${camera.lng.toFixed(5)}`, z: camera.zoom.toFixed(1) }));
      }
    },
    [url],
  );

  const bbox = bboxParam(area);
  const events = useQuery({
    queryKey: ['map-events', city.slug, bbox, filters.category, when, from, to, free, priceMax, filters.q],
    queryFn: () => browserApi().events.map({ city: city.slug, bbox, category: filters.category, when, from, to, free, priceMax, q: filters.q }),
    enabled: layer === 'events',
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  if (!chosenLayer && !autoLayer && events.data && !events.isPlaceholderData) {
    setAutoLayer(events.data.pins.length === 0 && !when && !from && !to && !free && priceMax === undefined ? 'places' : 'events');
  }
  const places = useQuery({
    queryKey: ['map-places', city.slug, bbox, filters.category, filters.q],
    queryFn: () =>
      browserApi().request<{ items: VenueSummary[]; nextCursor: string | null }>('GET', '/v1/venues', {
        query: { city: city.slug, bbox, category: filters.category, q: filters.q, limit: 50 },
      }),
    enabled: layer === 'places',
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  const active = layer === 'events' ? events : places;
  const pins = layer === 'events' ? (events.data?.pins ?? []) : [];
  const venues = layer === 'places' ? (places.data?.items ?? []) : [];

  const items: MapItem[] = useMemo(() => {
    if (layer === 'events')
      return (events.data?.pins ?? []).map((p) => ({
        id: p.id,
        lat: p.location.lat,
        lng: p.location.lng,
        title: p.title,
        color: eventColor(p, meta),
        icon: meta.categories.find((c) => c.id === p.categoryId)?.icon ?? 'map-pin',
      }));
    return (places.data?.items ?? []).map((v) => {
      const type = meta.venueTypes.find((x) => x.id === v.venueType);
      return { id: v.id, lat: v.location.lat, lng: v.location.lng, title: v.name, color: meta.categories.find((c) => c.id === type?.categoryId)?.color ?? null, icon: type?.icon ?? 'map-pin' };
    });
  }, [layer, events.data, places.data, meta]);

  const current = selected && items.some((i) => i.id === selected) ? selected : (items[0]?.id ?? null);
  const select = (id: string) => {
    setSelected(id);
    const item = items.find((i) => i.id === id);
    const camera = controller.current?.view();
    if (!item || !camera) return;
    const { west, east, north, south } = camera.bounds;
    if (item.lng < west || item.lng > east || item.lat < south || item.lat > north) controller.current?.flyTo(item);
  };

  const locate = () => {
    if (near.coords) controller.current?.flyTo(near.coords, 14);
    else near.request();
  };
  // Centre once when a position arrives after tapping "near me".
  useEffect(() => {
    if (!near.coords || centred.current || !measured.current) return;
    centred.current = true;
    controller.current?.flyTo(near.coords, 14);
  }, [near.coords]);

  const searchArea = () => {
    if (pending) setArea(pending);
    setPending(null);
    setSelected(null);
  };

  const listCards: ReactNode[] =
    layer === 'events' ? pins.map((p) => <EventPreview key={p.id} pin={p} city={city} />) : venues.map((v) => <PlaceRow key={v.id} place={v} />);
  const count = items.length;
  const countLabel = active.isSuccess ? tn('discovery.map.found', count) : t('common.loading');
  const truncated = layer === 'events' && events.data?.truncated;

  const chips = (
    <div className="flex flex-col gap-2">
      <Rail label={t('discovery.filters.label')} gap={8} stagger={false} bleed={false}>
        {filters.q ? (
          <Chip active onClick={() => set({ q: undefined })} icon={<Search size={14} aria-hidden="true" />}>
            {filters.q}
            <X size={14} aria-label={t('discovery.search.remove')} />
          </Chip>
        ) : null}
        {layer === 'events' ? (
          <>
            {WHEN_FILTERS.map((when) => (
              <Chip key={when} active={filters.when === when} onClick={() => set({ when: filters.when === when ? undefined : when })}>
                {t(`discovery.filters.${when}`)}
              </Chip>
            ))}
            <Chip active={Boolean(filters.from || filters.to)} popup onClick={() => openPanel('dates')} icon={<CalendarRange size={14} aria-hidden="true" />}>
              {filters.from || filters.to ? rangeLabel(filters, locale) : t('discovery.filters.pickDates')}
            </Chip>
            <Chip active={filters.price === 'free'} onClick={() => set({ price: filters.price === 'free' ? undefined : 'free' })}>
              {t('discovery.filters.free')}
            </Chip>
            <Chip active={Boolean(filters.price) && filters.price !== 'free'} popup onClick={() => openPanel('price')} icon={<IndianRupee size={14} aria-hidden="true" />}>
              {filters.price && filters.price !== 'free' ? priceLabel(filters.price, city.currency, locale, t) : t('discovery.filters.price')}
            </Chip>
          </>
        ) : null}
        {categories.map((c) => (
          <Chip key={c.id} active={filters.category === c.id} onClick={() => set({ category: filters.category === c.id ? undefined : c.id })} icon={<ApiIcon name={c.icon} size={14} />}>
            {localName(c.names)}
          </Chip>
        ))}
      </Rail>
    </div>
  );

  const layerSwitch = (
    <Segmented
      label={t('discovery.map.layers')}
      value={layer}
      className="shadow-raised"
      onChange={(next) => {
        setSelected(null);
        replaceUrl(url(filters, { layer: next }));
      }}
      items={[
        { id: 'events', label: t('discovery.map.events') },
        { id: 'places', label: t('discovery.map.places') },
      ]}
    />
  );

  const empty = active.isSuccess && count === 0;
  const listBody = active.isPending ? (
    <div className="flex flex-col gap-3" aria-busy="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton h-24 !rounded-card" />
      ))}
    </div>
  ) : empty ? (
    <EmptyState compact title={t('discovery.map.empty')} body={t('discovery.map.emptyBody')} />
  ) : (
    <ul className="stagger grid gap-3 md:grid-cols-2 lg:grid-cols-1">
      {listCards.map((card, i) => {
        const id = items[i]?.id;
        return (
          <li key={id} onPointerEnter={() => desktop && id && setSelected(id)} className={cn('rounded-card', desktop && id === current && 'ring-2 ring-accent')}>
            {card}
          </li>
        );
      })}
    </ul>
  );

  const map = (
    <div className="relative h-full w-full">
      <MapView
        items={items}
        center={start.center}
        zoom={start.zoom}
        selectedId={current}
        onSelect={select}
        onMove={onMove}
        userLocation={near.coords}
        controllerRef={controller}
        label={t('discovery.map.heading', { city: cityName })}
        className="absolute inset-0"
      />
      {pending ? (
        <div className="pointer-events-none absolute inset-x-0 top-32 z-10 flex justify-center lg:top-4">
          <Button onClick={searchArea} variant="inverse" leading={<RotateCw size={16} aria-hidden="true" />} className="reveal pointer-events-auto !rounded-full shadow-raised">
            {t('discovery.map.searchArea')}
          </Button>
        </div>
      ) : null}
      <button
        type="button"
        onClick={locate}
        aria-label={t('discovery.map.nearMe')}
        title={t('discovery.map.nearMe')}
        className="press absolute bottom-48 end-3 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-raised shadow-raised lg:bottom-6"
      >
        <LocateFixed size={20} aria-hidden="true" className={cn(near.status === 'locating' && 'animate-pulse', near.coords && 'text-violet')} />
      </button>
    </div>
  );

  return (
    <div className="fixed inset-x-0 top-16 bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom))] z-10 bg-bg sm:bottom-0 sm:start-[72px]">
      <h1 className="sr-only">{t('discovery.map.heading', { city: cityName })}</h1>
      <p role="status" className="sr-only">
        {countLabel}
      </p>

      {desktop ? (
        <div className="grid h-full grid-cols-[24rem_minmax(0,1fr)]">
          <section aria-label={t('discovery.map.list')} className="flex min-h-0 flex-col gap-3 border-e border-line p-4">
            {layerSwitch}
            {chips}
            <p className="text-meta font-extrabold text-fg-2">
              {countLabel}
              {truncated ? <span className="block text-caption font-semibold">{t('discovery.map.truncated', { count })}</span> : null}
            </p>
            {active.isError ? (
              <p role="alert" className="flex items-center justify-between gap-2 rounded-card bg-danger-soft p-3 text-secondary font-bold text-danger">
                {t('discovery.map.loadError')}
                <Button size="sm" variant="secondary" onClick={() => void active.refetch()}>
                  {t('common.retry')}
                </Button>
              </p>
            ) : null}
            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-2">{listBody}</div>
          </section>
          {map}
        </div>
      ) : view === 'list' ? (
        <div className="flex h-full flex-col gap-3 overflow-y-auto p-4 pb-24">
          <div className="flex justify-center">{layerSwitch}</div>
          {chips}
          <p className="text-meta font-extrabold text-fg-2">{countLabel}</p>
          {listBody}
        </div>
      ) : (
        <>
          {map}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 p-3">
            <div className="pointer-events-auto flex justify-center">{layerSwitch}</div>
            <div className="pointer-events-auto">{chips}</div>
          </div>
          <div className="absolute inset-x-0 bottom-24 z-10 lg:bottom-16">
            {active.isError ? (
              <div role="alert" className="mx-4 flex items-center justify-between gap-2 rounded-card bg-raised p-3 text-secondary font-bold shadow-raised">
                {t('discovery.map.loadError')}
                <Button size="sm" variant="secondary" onClick={() => void active.refetch()}>
                  {t('common.retry')}
                </Button>
              </div>
            ) : empty ? (
              <div className="reveal mx-4 rounded-card bg-raised p-4 text-center shadow-raised">
                <p className="text-body font-extrabold">{t('discovery.map.empty')}</p>
                <p className="text-secondary text-fg-2">{t('discovery.map.emptyBody')}</p>
              </div>
            ) : (
              <div className="reveal">
                {truncated ? <p className="mx-auto mb-1 w-fit rounded-full bg-scrim px-3 py-1 text-caption font-bold text-on-dark">{t('discovery.map.truncated', { count })}</p> : null}
                <PreviewPager
                  label={t('discovery.map.previews')}
                  selectedId={current}
                  onSelect={select}
                  items={items.map((item, i) => ({ id: item.id, node: listCards[i] }))}
                />
              </div>
            )}
          </div>
        </>
      )}

      {!desktop ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-10 z-20 flex justify-center">
          <button
            type="button"
            onClick={() => replaceUrl(url(filters, { view: view === 'list' ? 'map' : 'list' }))}
            className="press pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-inverse px-5 text-meta font-extrabold text-inverse-fg shadow-raised"
          >
            {view === 'list' ? <MapIcon size={16} aria-hidden="true" /> : <LayoutList size={16} aria-hidden="true" />}
            {view === 'list' ? t('discovery.map.map') : t('discovery.map.list')}
          </button>
        </div>
      ) : null}

      {panelUsed ? (
        <>
          <Sheet open={panel === 'dates'} onClose={() => setPanel(null)} title={t('discovery.filters.dateRange')}>
            <DateRangeForm
              key={`${filters.from ?? ''}-${filters.to ?? ''}-${panel}`}
              from={filters.from}
              to={filters.to}
              timezone={city.timezone}
              onApply={(from, to) => {
                set({ from, to, when: undefined });
                setPanel(null);
              }}
            />
          </Sheet>
          <Sheet open={panel === 'price'} onClose={() => setPanel(null)} title={t('discovery.filters.price')}>
            <PriceOptions
              value={filters.price}
              currency={city.currency}
              onChoose={(price) => {
                set({ price });
                setPanel(null);
              }}
            />
          </Sheet>
        </>
      ) : null}
    </div>
  );
}
