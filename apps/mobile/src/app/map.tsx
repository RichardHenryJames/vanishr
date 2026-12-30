import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutDown, SlideInDown, SlideOutDown, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef, type GeoJSONSourceRef, type LngLatBounds, type MapRef, type PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { radius, space, type LatLng, type MapPin, type Page, type VenueSummary } from '@irl/shared';
import { api } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { track } from '@/analytics/track';
import { useNearMe } from '@/location/useNearMe';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { EmptyState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { VenueRow } from '@/cards/cards';
import { CitySheet } from '@/features/discovery/CitySheet';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { EventPinCard, SelectedPin, YouDot } from '@/features/discovery/mapBits';
import { useMapStyle } from '@/features/discovery/maps';
import { openVenue } from '@/features/discovery/nav';
import { activeCount, filtersFromParams, NO_FILTERS, type EventFilters } from '@/features/discovery/filters';
import { FilterSheet, formatAmount } from '@/features/discovery/FilterSheet';
import { dayRange, todayKey } from '@/features/discovery/time';
import { dateParts } from '@/util/dates';

type Mode = 'events' | 'places';
const CARD_GAP = space[2];
const VENUE_LIMIT = 50;

interface Item {
  id: string;
  location: LatLng;
  color: string;
}

function areaAround(center: LatLng, km: number): string {
  const lat = km / 111;
  const lng = km / (111 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
  return [center.lng - lng, center.lat - lat, center.lng + lng, center.lat + lat].map((n) => n.toFixed(5)).join(',');
}

export default function MapScreen() {
  const params = useLocalSearchParams<{ mode?: string; category?: string; lat?: string; lng?: string; when?: string; date?: string; free?: string; priceMax?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { slug, city, timezone, currency, meta } = useCurrentCity();
  const near = useNearMe();
  const mapStyle = useMapStyle();

  const [chosen, setMode] = useState<Mode | null>(params.mode === 'places' || params.mode === 'events' ? params.mode : null);
  const mode: Mode = chosen ?? 'events';
  const [listView, setListView] = useState(false);
  // Date and price apply to events; the category chips also filter places.
  const [filters, setFilters] = useState<EventFilters>(() => filtersFromParams(params));
  const [filterSheet, setFilterSheet] = useState(false);
  const { category, when, date, free, priceMax } = filters;
  const update = (patch: Partial<EventFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const [area, setArea] = useState<{ city: string; bbox: string } | null>(null);
  const [moved, setMoved] = useState<{ city: string; bounds: LngLatBounds } | null>(null);
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [mapKey, setMapKey] = useState(0);
  const [citySheet, setCitySheet] = useState(false);

  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const source = useRef<GeoJSONSourceRef>(null);
  const pager = useRef<FlatList<Item>>(null);
  const zoom = useRef(11);

  useEffect(() => {
    track('map_opened', { surface: 'map' });
  }, []);

  const asked = params.lat && params.lng ? { lat: Number(params.lat), lng: Number(params.lng) } : null;
  const focus = asked && Number.isFinite(asked.lat) && Number.isFinite(asked.lng) ? asked : null;
  const origin = focus ?? city?.center ?? null;
  const bbox = area && area.city === slug ? area.bbox : origin ? areaAround(origin, focus ? 3 : Math.min(40, city?.radiusKm ?? 25)) : null;
  const movedHere = moved && moved.city === slug ? moved.bounds : null;
  // A selection belongs to one set of results; changing the area or filters starts again at the first card.
  const resultKey = `${mode}|${bbox}|${when}|${date}|${free}|${priceMax}|${category}`;
  const selectedId = selection?.key === resultKey ? selection.id : null;
  const setSelectedId = (id: string) => setSelection({ key: resultKey, id });

  const eventsQuery = useQuery({
    queryKey: ['map-events', slug, bbox, when, date, free, priceMax, category, lang],
    queryFn: () =>
      api.events.map({
        city: slug!,
        bbox: bbox!,
        category: category ?? undefined,
        ...(date ? dayRange(date, timezone) : { when: when ?? undefined }),
        ...(free ? { free: true } : { priceMax: priceMax ?? undefined }),
      }),
    enabled: mode === 'events' && Boolean(slug && bbox),
    placeholderData: (previous) => previous,
  });
  // Opened without a chosen layer or filter: where there are no events, show the places instead of an empty map.
  if (chosen === null && eventsQuery.data && !eventsQuery.isPlaceholderData) {
    setMode(eventsQuery.data.total === 0 && !when && !date && !free && priceMax == null ? 'places' : 'events');
  }
  const placesQuery = useQuery({
    queryKey: ['map-places', slug, bbox, category, lang],
    queryFn: () => api.request<Page<VenueSummary>>('GET', '/v1/venues', { query: { city: slug!, bbox: bbox!, category: category ?? undefined, limit: VENUE_LIMIT } }),
    enabled: mode === 'places' && Boolean(slug && bbox),
    placeholderData: (previous) => previous,
  });
  const active = mode === 'events' ? eventsQuery : placesQuery;

  const categoryColor = useMemo(() => Object.fromEntries((meta.data?.categories ?? []).map((c) => [c.id, c.color])) as Record<string, string>, [meta.data]);

  const items = useMemo<Item[]>(
    () =>
      mode === 'events'
        ? (eventsQuery.data?.pins ?? []).map((p) => ({ id: p.id, location: p.location, color: p.color }))
        : (placesQuery.data?.items ?? []).map((v) => ({ id: v.id, location: v.location, color: categoryColor[v.categoryIds[0] ?? ''] ?? '#8D75FF' })),
    [mode, eventsQuery.data, placesQuery.data, categoryColor],
  );

  const geojson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: items.map((item) => ({
        type: 'Feature',
        properties: { pid: item.id, color: item.color },
        geometry: { type: 'Point', coordinates: [item.location.lng, item.location.lat] },
      })),
    }),
    [items],
  );

  const index = Math.max(0, items.findIndex((i) => i.id === selectedId));
  const selected = items[index] ?? null;
  const cardWidth = Math.min(360, width - space[4] * 3);
  const interval = cardWidth + CARD_GAP;
  const total = mode === 'events' ? (eventsQuery.data?.total ?? 0) : items.length;
  const truncated = mode === 'events' ? Boolean(eventsQuery.data?.truncated) : Boolean(placesQuery.data?.nextCursor);

  const select = (id: string, scroll: boolean) => {
    setSelectedId(id);
    const at = items.findIndex((i) => i.id === id);
    if (scroll && at >= 0) pager.current?.scrollToIndex({ index: at, animated: true });
  };

  const onSourcePress = async (event: { nativeEvent: PressEventWithFeatures; stopPropagation: () => void }) => {
    event.stopPropagation();
    const feature = event.nativeEvent.features[0];
    if (!feature || feature.geometry.type !== 'Point') return;
    const [lng, lat] = feature.geometry.coordinates as [number, number];
    const properties = feature.properties ?? {};
    if (properties.cluster) {
      const expand = await source.current?.getClusterExpansionZoom(Number(properties.cluster_id)).catch(() => zoom.current + 2);
      camera.current?.easeTo({ center: [lng, lat], zoom: (expand ?? zoom.current + 2) + 0.4, duration: 500 });
    } else if (typeof properties.pid === 'string') {
      select(properties.pid, true);
    }
  };

  const locate = async () => {
    const coords = near.coords ?? (await near.request());
    if (!coords) {
      showToast({ message: t('home.nearMeDenied'), icon: 'location-outline', actionLabel: t('discovery.common.openSettings'), onAction: () => void Linking.openSettings() });
      return;
    }
    camera.current?.flyTo({ center: [coords.lng, coords.lat], zoom: 13.5, duration: 900 });
    if (slug) setArea({ city: slug, bbox: areaAround(coords, 4) });
    setMoved(null);
  };

  const searchHere = () => {    if (!movedHere || !slug) return;
    setArea({ city: slug, bbox: movedHere.map((n) => n.toFixed(5)).join(',') });
    setMoved(null);
  };

  const categories = meta.data?.categories ?? [];
  const count = activeCount(filters);
  // Places only use the category filter.
  const filtered = mode === 'events' ? count > 0 : category !== null;
  const clearFilters = () => setFilters(NO_FILTERS);
  const preview = (id: string) =>
    mode === 'events' ? (
      <EventPreview pin={eventsQuery.data?.pins.find((p) => p.id === id)} timezone={timezone} />
    ) : (
      <PlacePreview venue={placesQuery.data?.items.find((v) => v.id === id)} />
    );

  const header = (
    <View style={[styles.top, { paddingTop: insets.top + space[1] }]} pointerEvents="box-none">
      <View style={styles.row} pointerEvents="box-none">
        <IconButton icon="arrow-back" label={t('common.back')} background={colors.surfaceRaised} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home' as Href))} />
        <PressableScale
          haptic="tick"
          onPress={() => setCitySheet(true)}
          accessibilityLabel={t('discovery.city.change', { city: cityDisplayName(city, lang) })}
          style={[styles.cityPill, { backgroundColor: colors.surfaceRaised }]}>
          <Icon name="location" size={16} color={colors.violet} />
          <Text variant="meta" numberOfLines={1} style={styles.shrink}>
            {cityDisplayName(city, lang)}
          </Text>
          <Icon name="chevron-down" size={14} color={colors.textSecondary} />
        </PressableScale>
        <View style={styles.flex} />
        <IconButton
          testID="map-list-toggle"
          icon={listView ? 'map-outline' : 'list'}
          label={listView ? t('discovery.map.showMap') : t('discovery.map.showList')}
          background={colors.surfaceRaised}
          onPress={() => setListView((v) => !v)}
        />
      </View>
      <SegmentedControl
        style={styles.segment}
        accessibilityLabel={t('discovery.map.title')}
        segments={[
          { value: 'events', label: t('discovery.map.events') },
          { value: 'places', label: t('discovery.map.places') },
        ]}
        value={mode}
        onChange={setMode}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {mode === 'events' ? (
          <>
            <Chip
              testID="map-filters"
              icon="options-outline"
              label={count ? t('discovery.common.filtersCount', { count }) : t('discovery.common.filters')}
              selected={count > 0}
              onPress={() => setFilterSheet(true)}
            />
            {date || when === 'week' ? (
              <Chip icon="close" label={date ? dateParts(date, lang).long : t('common.thisWeek')} selected onPress={() => update({ date: null, when: null })} />
            ) : null}
            {(['today', 'tomorrow', 'weekend'] as const).map((w) => (
              <Chip key={w} label={t(`common.${w}`)} selected={!date && when === w} onPress={() => update({ when: !date && when === w ? null : w, date: null })} />
            ))}
            <Chip label={t('discovery.explore.free')} selected={free} onPress={() => update({ free: !free, priceMax: null })} />
            {!free && priceMax !== null ? (
              <Chip icon="close" label={t('discovery.filters.priceUnder', { amount: formatAmount(priceMax, currency, lang) })} selected onPress={() => update({ priceMax: null })} />
            ) : null}
          </>
        ) : null}
        {categories.map((c) => (
          <Chip key={c.id} label={c.names[lang]} color={c.color} selected={category === c.id} onPress={() => update({ category: category === c.id ? null : c.id })} />
        ))}
      </ScrollView>
      {!listView && movedHere ? (
        <Animated.View entering={ZoomIn.springify()} exiting={ZoomOut.duration(140)} style={styles.searchHere}>
          <PressableScale testID="map-search-area" haptic="toggle" onPress={searchHere} accessibilityLabel={t('discovery.map.searchArea')} style={[styles.searchButton, { backgroundColor: colors.inverse }]}>
            <Icon name="search" size={16} color={colors.inverseText} />
            <Text variant="meta" tone="inverse">
              {t('discovery.map.searchArea')}
            </Text>
          </PressableScale>
        </Animated.View>
      ) : null}
      {!listView && slug ? (
        <View style={styles.count} pointerEvents="box-none" accessibilityLiveRegion="polite">
          <View style={[styles.countPill, { backgroundColor: colors.surfaceRaised }]}>
            {active.isFetching ? <ActivityIndicator size="small" color={colors.violet} /> : null}
            <Text variant="caption" weight={700}>
              {active.isFetching
                ? t('discovery.map.loading')
                : active.isError
                  ? t('errors.network')
                  : truncated
                    ? t('discovery.map.truncated', { count: items.length })
                    : mode === 'events'
                      ? tp('discovery.map.foundEvents', total)
                      : tp('discovery.map.foundPlaces', total)}
            </Text>
            {active.isError ? (
              <PressableScale haptic="tick" onPress={() => void active.refetch()} accessibilityLabel={t('common.retry')} style={styles.retry}>
                <Text variant="caption" weight={800} tone="violet">
                  {t('common.retry')}
                </Text>
              </PressableScale>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      {origin && city ? (
        <Map
          key={`${city.slug}-${mapKey}`}
          ref={map}
          style={styles.fill}
          mapStyle={mapStyle}
          androidView="texture"
          attribution={false}
          logo={false}
          compass={false}
          touchPitch={false}
          onDidFailLoadingMap={() => setFailed(true)}
          onDidFinishLoadingMap={() => setFailed(false)}
          onRegionDidChange={(event) => {
            const state = event.nativeEvent;
            zoom.current = state.zoom;
            if (state.userInteraction && slug) setMoved({ city: slug, bounds: state.bounds });
          }}>
          <Camera ref={camera} initialViewState={{ center: [origin.lng, origin.lat], zoom: focus ? 14 : 11 }} />
          <GeoJSONSource id="irl-pins" ref={source} data={geojson} cluster clusterRadius={48} clusterMaxZoom={14} onPress={(e) => void onSourcePress(e)}>
            <Layer
              id="irl-clusters"
              type="circle"
              filter={['has', 'point_count']}
              paint={{
                'circle-color': colors.accent,
                'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 50, 28],
                'circle-stroke-width': 4,
                'circle-stroke-color': colors.surfaceRaised,
                'circle-radius-transition': { duration: 300, delay: 0 },
              }}
            />
            <Layer
              id="irl-cluster-count"
              type="symbol"
              filter={['has', 'point_count']}
              layout={{ 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }}
              paint={{ 'text-color': colors.textOnAccent }}
            />
            <Layer
              id="irl-points"
              type="circle"
              filter={['!', ['has', 'point_count']]}
              paint={{ 'circle-color': ['get', 'color'], 'circle-radius': 9, 'circle-stroke-width': 3, 'circle-stroke-color': '#FFFFFF' }}
            />
          </GeoJSONSource>
          {selected ? (
            <Marker key={selected.id} id="irl-selected" lngLat={[selected.location.lng, selected.location.lat]} anchor="center">
              <SelectedPin color={selected.color} />
            </Marker>
          ) : null}
          {near.coords ? (
            <Marker id="irl-you" lngLat={[near.coords.lng, near.coords.lat]} anchor="center">
              <YouDot />
            </Marker>
          ) : null}
        </Map>
      ) : (
        <View style={[styles.fill, styles.center]}>
          {meta.isError || meta.isPaused ? (
            <EmptyState illustration="error" title={t('discovery.map.failedTitle')} body={t('errors.network')} actionLabel={t('common.retry')} onAction={() => void meta.refetch()} />
          ) : (
            <ActivityIndicator color={colors.violet} accessibilityLabel={t('common.loading')} />
          )}
        </View>
      )}

      {failed ? (
        <Animated.View entering={FadeIn} style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.background }]}>
          <EmptyState
            illustration="offline"
            title={t('discovery.map.failedTitle')}
            body={t('errors.network')}
            actionLabel={t('common.retry')}
            onAction={() => {
              setFailed(false);
              setMapKey((k) => k + 1);
            }}
          />
        </Animated.View>
      ) : null}

      {listView ? (
        <Animated.View
          entering={SlideInDown.springify().damping(24).stiffness(180)}
          exiting={SlideOutDown.duration(220)}
          style={[styles.listPanel, { backgroundColor: colors.background, top: insets.top + 160 }]}>
          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + space[6] }]}
            ListEmptyComponent={
              active.isPending ? (
                <ActivityIndicator color={colors.violet} />
              ) : (
                <EmptyState
                  illustration="no-results"
                  title={t('discovery.map.emptyTitle')}
                  body={t('discovery.map.emptyBody')}
                  actionLabel={filtered ? t('discovery.explore.clearFilters') : undefined}
                  onAction={filtered ? clearFilters : undefined}
                  compact
                />
              )
            }
            renderItem={({ item }) => preview(item.id)}
          />
        </Animated.View>
      ) : null}

      {!listView ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space[2] }]} pointerEvents="box-none">
          <View style={styles.controls} pointerEvents="box-none">
            <PressableScale haptic="tick" onPress={() => void map.current?.showAttribution()} accessibilityLabel={t('discovery.map.attributionHint')} style={styles.attributionTouch}>
              <View style={[styles.attribution, { backgroundColor: colors.overlay }]}>
                <Text variant="caption" tone="onDark" maxFontSizeMultiplier={1.2} style={styles.attributionText}>
                  {t('discovery.map.attribution')}
                </Text>
              </View>
            </PressableScale>
            <View style={styles.side}>
              <Round icon="add" label={t('discovery.map.zoomIn')} onPress={() => camera.current?.zoomTo(zoom.current + 1, { duration: 250 })} />
              <Round icon="remove" label={t('discovery.map.zoomOut')} onPress={() => camera.current?.zoomTo(zoom.current - 1, { duration: 250 })} />
              <Round icon={near.coords ? 'navigate' : 'navigate-outline'} label={t('discovery.map.locate')} onPress={() => void locate()} busy={near.busy} testID="map-locate" />
            </View>
          </View>
          {items.length ? (
            <Animated.View key={mode} entering={FadeInDown.springify().damping(20)} exiting={FadeOutDown.duration(160)}>
              <FlatList
                key={resultKey}
                ref={pager}
                testID="map-pager"
                horizontal
                data={items}
                keyExtractor={(i) => i.id}
                showsHorizontalScrollIndicator={false}
                snapToInterval={interval}
                decelerationRate="fast"
                disableIntervalMomentum
                contentContainerStyle={styles.pager}
                getItemLayout={(_, i) => ({ length: interval, offset: interval * i, index: i })}
                initialNumToRender={3}
                windowSize={5}
                onMomentumScrollEnd={(event) => {
                  const next = Math.round(event.nativeEvent.contentOffset.x / interval);
                  const item = items[next];
                  if (!item || item.id === selected?.id) return;
                  setSelectedId(item.id);
                  camera.current?.easeTo({ center: [item.location.lng, item.location.lat], duration: 400 });
                }}
                renderItem={({ item }) => <View style={{ width: cardWidth, marginRight: CARD_GAP }}>{preview(item.id)}</View>}
              />
            </Animated.View>
          ) : !active.isPending && !active.isError && slug ? (
            <Animated.View entering={FadeInDown} style={[styles.emptyCard, { backgroundColor: colors.surfaceRaised }]}>
              <Text variant="bodyStrong">{t('discovery.map.emptyTitle')}</Text>
              <Text variant="secondary" tone="secondary">
                {t('discovery.map.emptyBody')}
              </Text>
              {filtered ? (
                <PressableScale haptic="tick" onPress={clearFilters} accessibilityLabel={t('discovery.explore.clearFilters')} style={styles.clear}>
                  <Icon name="refresh" size={16} color={colors.violet} />
                  <Text variant="meta" tone="violet">
                    {t('discovery.explore.clearFilters')}
                  </Text>
                </PressableScale>
              ) : null}
            </Animated.View>
          ) : null}
        </View>
      ) : null}

      {header}
      <FilterSheet
        visible={filterSheet}
        value={filters}
        categories={categories.map((c) => ({ id: c.id, name: c.names[lang], color: c.color, icon: c.icon }))}
        today={todayKey(timezone)}
        currency={currency}
        onApply={setFilters}
        onClose={() => setFilterSheet(false)}
      />
      <CitySheet
        visible={citySheet}
        onClose={() => setCitySheet(false)}
        onPicked={(next) => {
          setMoved(null);
          setArea(null);
          zoom.current = 11;
          router.setParams({ lat: '', lng: '' });
          if (next.slug === slug) camera.current?.flyTo({ center: [next.center.lng, next.center.lat], zoom: 11, duration: 700 });
        }}
      />
    </View>
  );
}

function EventPreview({ pin, timezone }: { pin: MapPin | undefined; timezone: string }) {
  return pin ? <EventPinCard pin={pin} timezone={timezone} /> : null;
}

function PlacePreview({ venue }: { venue: VenueSummary | undefined }) {
  const { colors } = useTheme();
  return venue ? (
    <View style={[styles.venueCard, { backgroundColor: colors.surfaceRaised }]}>
      <VenueRow venue={venue} surface="map" onPress={() => openVenue(venue, 'map')} />
    </View>
  ) : null;
}

function Round({ icon, label, onPress, busy, testID }: { icon: IconName; label: string; onPress: () => void; busy?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} haptic="tick" onPress={onPress} accessibilityLabel={label} accessibilityState={{ busy }} style={[styles.round, { backgroundColor: colors.surfaceRaised }]}>
      {busy ? <ActivityIndicator size="small" color={colors.violet} /> : <Icon name={icon} size={20} />}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', left: 0, right: 0, top: 0, gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[3] },
  cityPill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[3], maxWidth: '60%', elevation: 3 },
  segment: { marginHorizontal: space[3], elevation: 3 },
  chips: { paddingHorizontal: space[3], gap: space[2] },
  searchHere: { alignSelf: 'center' },
  searchButton: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[4], elevation: 4 },
  count: { alignItems: 'center' },
  countPill: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.pill, paddingHorizontal: space[3], minHeight: 28, elevation: 2 },
  retry: { minHeight: 44, justifyContent: 'center', marginVertical: -space[2] },
  listPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, elevation: 8 },
  listContent: { padding: space[4], gap: space[3] },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: space[2] },
  controls: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: space[3] },
  attributionTouch: { minHeight: 44, justifyContent: 'flex-end', flexShrink: 1 },
  attribution: { borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 2 },
  attributionText: { fontSize: 10, lineHeight: 14 },
  side: { gap: space[2] },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  pager: { paddingHorizontal: space[4], paddingVertical: space[1] },
  venueCard: { borderRadius: radius.card, padding: space[2], minHeight: 100, justifyContent: 'center', elevation: 6 },
  emptyCard: { marginHorizontal: space[4], borderRadius: radius.card, padding: space[4], gap: space[1], elevation: 4 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
});
