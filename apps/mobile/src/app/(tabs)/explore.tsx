import { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View, type FlatListProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { radius, space, type CategoryChip, type EventCard as Event, type HangoutCard as Place } from '@irl/shared';
import { api } from '@/api/client';
import { useCityOptions } from '@/api/meta';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useSession } from '@/auth/session';
import { AdSlot } from '@/ads/AdSlot';
import { useNearMe } from '@/location/useNearMe';
import { useOffline } from '@/hooks/useOffline';
import { PressableScale } from '@/motion/PressableScale';
import { PullToRefresh } from '@/motion/PullToRefresh';
import { Entrance } from '@/motion/Entrance';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { useTabBarSpace } from '@/features/shell/TabBar';
import { centred, maxWidths, useColumns } from '@/ui/layout';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { Button } from '@/ui/Button';
import { SectionHeader } from '@/ui/SectionHeader';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { EventCard } from '@/cards/EventCard';
import { dateParts } from '@/util/dates';
import { SearchPill } from '@/features/discovery/bits';
import { CitySheet } from '@/features/discovery/CitySheet';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { FilterSheet } from '@/features/discovery/FilterSheet';
import { activeCount, exploreView, filtersFromParams, initialSegment, NO_FILTERS, toEventQuery, type EventFilters, type ExploreSegment as Segment, type WhenFilter } from '@/features/discovery/filters';
import { CategoryTiles } from '@/features/discovery/home/CategoryTiles';
import { PlaceRows } from '@/features/discovery/home/PlaceList';
import { PlacePhotoCard } from '@/features/discovery/home/Spotlight';
import { apiIcon } from '@/features/discovery/icons';
import { trackImpression } from '@/features/discovery/impressions';
import { CardSkeletons, PageFooter } from '@/features/discovery/listBits';
import { openEvent, openHangouts, openMap, openSearch, type ExploreParams } from '@/features/discovery/nav';
import { placeTypeChips } from '@/features/discovery/showcase';
import { todayKey } from '@/features/discovery/time';
import { usePlaceShowcase } from '@/features/discovery/usePlaceShowcase';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';

/** Event cards (several per row on wide screens), or the places view: photo rows, "load more", compact rows, all places. */
type Row =
  | { key: string; type: 'events'; items: Event[] }
  | { key: string; type: 'photos'; places: Place[] }
  | { key: string; type: 'rest'; places: Place[]; afterPhotos: boolean }
  | { key: string; type: 'more' | 'all' | 'ad' };

const onViewable: NonNullable<FlatListProps<Row>['onViewableItemsChanged']> = ({ viewableItems }) => {
  for (const token of viewableItems) {
    const row = token.item as Row;
    if (row.type === 'events') row.items.forEach((event) => trackImpression('event', event.id, 'explore'));
  }
};
const viewability = { itemVisiblePercentThreshold: 50, minimumViewTime: 500 };

export default function ExploreScreen() {
  const params = useLocalSearchParams<Record<keyof ExploreParams | 'at' | 'free' | 'date', string>>();
  const { colors } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const tabBarSpace = useTabBarSpace();
  const userId = useSession().user?.id ?? '';
  const { slug, city, timezone, currency } = useCurrentCity();
  const near = useNearMe();
  const offline = useOffline();
  const [filters, setFilters] = useState<EventFilters>(() => filtersFromParams(params));
  const [segment, setSegment] = useState<Segment>(() => initialSegment(params));
  /** A kind of place picked in the places view. */
  const [type, setType] = useState<string | null>(null);
  const [askedForEvents, setAskedForEvents] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [citySheet, setCitySheet] = useState(false);
  const [appliedAt, setAppliedAt] = useState(params.at);

  // A shortcut from Home (categories, "see all") re-applies its filters even if this tab is already mounted.
  if (params.at !== appliedAt) {
    setAppliedAt(params.at);
    setFilters(filtersFromParams(params));
    setSegment(initialSegment(params));
    setType(null);
    setAskedForEvents(false);
  }
  const choose = (next: Segment) => {
    setSegment(next);
    setAskedForEvents(next === 'events');
  };

  const options = useCityOptions(slug, [filters.category, type]);
  const categories: CategoryChip[] = options.categories.map((c) => ({ id: c.id, name: c.names[lang], color: c.color, icon: c.icon }));
  const typeChips = placeTypeChips(options.venueTypes, filters.category);
  const today = todayKey(timezone);
  const eventQuery = slug ? toEventQuery(filters, slug, timezone, near.coords) : null;

  const events = useInfiniteQuery({
    queryKey: ['explore-events', lang, userId, eventQuery],
    queryFn: ({ pageParam }) => api.events.list({ ...eventQuery!, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: segment === 'events' && Boolean(slug),
  });

  const count = activeCount(filters);
  const filtered = count > 0 || type !== null;
  const { view, nothingScheduled } = exploreView(segment, filters, events.data?.pages[0]?.items.length, askedForEvents);
  const meanwhile = view !== segment;
  const showEvents = view === 'events';

  const places = usePlaceShowcase(
    !showEvents && slug
      ? {
          city: slug,
          category: filters.category ?? undefined,
          type: type ?? undefined,
          ...(near.coords ?? {}),
          ...(near.coords && filters.radiusKm ? { radiusKm: filters.radiusKm } : {}),
        }
      : null,
    lang,
    userId,
  );

  const { pictured, rest, pending, hasMore } = places;
  const columns = useColumns();
  const photoColumns = columns + 1;

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    if (showEvents) {
      const items = events.data?.pages.flatMap((p) => p.items) ?? [];
      for (let i = 0; i < items.length; i += columns) out.push({ key: items[i]!.id, type: 'events', items: items.slice(i, i + columns) });
      if (items.length > 4) out.splice(Math.ceil(4 / columns), 0, { key: 'ad', type: 'ad' });
      return out;
    }
    if (pending) return out;
    for (let i = 0; i < pictured.length; i += photoColumns) out.push({ key: pictured[i]!.id, type: 'photos', places: pictured.slice(i, i + photoColumns) });
    if (pictured.length > 4) out.splice(Math.ceil(4 / photoColumns), 0, { key: 'ad', type: 'ad' });
    if (pictured.length && hasMore) out.push({ key: 'more', type: 'more' });
    if (rest.length) out.push({ key: 'rest', type: 'rest', places: rest, afterPhotos: pictured.length > 0 });
    if (out.length) out.push({ key: 'all', type: 'all' });
    return out;
  }, [showEvents, events.data, pending, pictured, rest, hasMore, columns, photoColumns]);

  const ensureLocation = async () => Boolean(near.coords ?? (await near.request()));
  const toggleNear = async () => {
    if (near.coords) return near.clear();
    if (!(await near.request())) {
      showToast({ message: t('home.nearMeDenied'), icon: 'location-outline', actionLabel: t('discovery.common.openSettings'), onAction: () => void Linking.openSettings() });
    }
  };
  // The map opens with the same choices as the list.
  const openFilteredMap = () =>
    openMap({
      mode: view === 'places' ? 'places' : undefined,
      category: filters.category ?? undefined,
      when: filters.date ? undefined : (filters.when ?? undefined),
      date: filters.date ?? undefined,
      free: filters.free ? '1' : undefined,
      priceMax: filters.priceMax ?? undefined,
    });
  // "All places" (who is going where) keeps the kind, or the kinds of the chosen category.
  const openAllPlaces = () => openHangouts({ type: type ?? (filters.category ? typeChips.slice(0, 10).map((v) => v.id).join(',') : undefined) });
  const update = (patch: Partial<EventFilters>) => {
    if (patch.category !== undefined && patch.category !== filters.category) setType(null);
    setFilters((f) => ({ ...f, ...patch }));
  };
  const clearFilters = () => {
    setType(null);
    setFilters(NO_FILTERS);
  };
  const quick = (when: WhenFilter) => update({ when: filters.when === when && !filters.date ? null : when, date: null });

  const { pulling, refresh } = usePullRefresh(() => (meanwhile ? Promise.all([events.refetch(), places.refetch()]) : showEvents ? events.refetch() : places.refetch()));

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <Text variant="headline" accessibilityRole="header">
            {t('explore.title')}
          </Text>
          <PressableScale haptic="tick" onPress={() => setCitySheet(true)} accessibilityLabel={t('discovery.city.change', { city: cityDisplayName(city, lang) })} style={styles.cityLink}>
            <Icon name="location-outline" size={14} color={colors.violet} />
            <Text variant="meta" tone="violet">
              {cityDisplayName(city, lang) || t('home.changeCity')}
            </Text>
            <Icon name="chevron-down" size={12} color={colors.violet} />
          </PressableScale>
        </View>
        <IconButton testID="explore-hangouts" icon="people-outline" label={t('discovery.explore.hangoutsTitle')} onPress={() => openHangouts()} background={colors.surfaceRaised} />
        <IconButton testID="explore-map" icon="map-outline" label={t('discovery.explore.mapTitle')} onPress={openFilteredMap} background={colors.surfaceRaised} />
      </View>
      <View style={styles.pad}>
        <SearchPill label={t('explore.searchPlaceholder', { city: cityDisplayName(city, lang) })} onPress={() => openSearch()} />
      </View>
      {categories.length ? <CategoryTiles categories={categories} selected={filters.category} onSelect={(category) => update({ category })} /> : null}
      <View style={styles.pad}>
        <SegmentedControl
          accessibilityLabel={t('discovery.explore.segment')}
          segments={[
            { value: 'places', label: t('explore.places') },
            { value: 'events', label: t('explore.events') },
          ]}
          value={view}
          onChange={choose}
        />
      </View>
      {meanwhile ? (
        <View style={styles.pad}>
          <View testID="explore-showing-places" style={[styles.notice, { backgroundColor: colors.violetSoft }]}>
            <View style={styles.noticeLine} accessible accessibilityLiveRegion="polite">
              <Icon name="information-circle-outline" size={20} color={colors.violet} />
              <Text variant="bodyStrong" style={styles.flex}>
                {t(filters.category ? 'explore.showingPlacesInCategory' : 'explore.showingPlaces')}
              </Text>
            </View>
            <Button testID="explore-back-to-events" size="md" variant="secondary" icon="arrow-undo-outline" label={t('explore.backToEvents')} onPress={() => choose('events')} />
          </View>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {showEvents ? (
          <>
            <Chip
              testID="explore-filters"
              icon="options-outline"
              label={count ? t('discovery.common.filtersCount', { count }) : t('discovery.common.filters')}
              selected={count > 0}
              onPress={() => setSheet(true)}
            />
            {filters.date ? <Chip icon="close" label={dateParts(filters.date, lang).long} selected onPress={() => update({ date: null })} /> : null}
            <Chip testID="explore-today" label={t('common.today')} selected={!filters.date && filters.when === 'today'} onPress={() => quick('today')} />
            <Chip label={t('common.tomorrow')} selected={!filters.date && filters.when === 'tomorrow'} onPress={() => quick('tomorrow')} />
            <Chip label={t('common.weekend')} selected={!filters.date && filters.when === 'weekend'} onPress={() => quick('weekend')} />
            <Chip label={t('discovery.explore.free')} selected={filters.free} onPress={() => update({ free: !filters.free, priceMax: null })} />
          </>
        ) : (
          <>
            <Chip
              testID="explore-near"
              icon={near.coords ? 'close-circle' : 'navigate-outline'}
              label={near.busy ? t('common.loading') : near.coords ? t('discovery.home.nearOn') : t('discovery.home.near')}
              selected={Boolean(near.coords)}
              onPress={() => void toggleNear()}
            />
            {typeChips.length > 1 ? (
              <>
                <Chip testID="explore-type-all" label={t('discovery.explore.allTypes')} selected={!type} onPress={() => setType(null)} />
                {typeChips.map((v) => (
                  <Chip key={v.id} testID={`explore-type-${v.id}`} label={v.names[lang]} icon={apiIcon(v.icon)} selected={type === v.id} onPress={() => setType(type === v.id ? null : v.id)} />
                ))}
              </>
            ) : null}
          </>
        )}
        {filtered ? <Chip icon="refresh" label={t('discovery.explore.clearFilters')} onPress={clearFilters} /> : null}
      </ScrollView>
    </View>
  );

  const offlineState = <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={refresh} />;
  const emptyEvents =
    events.isPending && !offline ? (
      <CardSkeletons />
    ) : events.isError || (events.isPending && offline) ? (
      offline ? (
        offlineState
      ) : (
        <ErrorState title={t('explore.errorTitle')} onRetry={refresh} />
      )
    ) : nothingScheduled && !filters.category ? (
      <EmptyState illustration="no-events" title={t('explore.noneYetTitle')} body={t('explore.noneYetBody')} actionLabel={t('explore.showPlaces')} onAction={() => choose('places')} />
    ) : (
      <EmptyState
        illustration={filtered ? 'no-results' : 'no-events'}
        title={t('explore.emptyTitle')}
        body={t('explore.emptyBody')}
        actionLabel={filtered ? t('discovery.explore.clearFilters') : t('discovery.explore.hangoutsTitle')}
        onAction={filtered ? clearFilters : () => openHangouts()}
      />
    );
  const emptyPlaces =
    places.pending && !offline && !places.failed ? (
      <PhotoSkeletons columns={photoColumns} />
    ) : places.failed || (places.pending && offline) ? (
      offline ? (
        offlineState
      ) : (
        <ErrorState title={t('discovery.hangouts.errorTitle')} onRetry={refresh} />
      )
    ) : (
      <EmptyState
        illustration={filtered ? 'no-results' : 'no-events'}
        title={t('explore.placesEmptyTitle')}
        body={t('explore.placesEmptyBody')}
        actionLabel={filtered ? t('discovery.explore.clearFilters') : t('discovery.explore.seeEvents')}
        onAction={filtered ? clearFilters : () => choose('events')}
      />
    );

  const renderRow = ({ item, index }: { item: Row; index: number }) => {
    switch (item.type) {
      case 'ad':
        return <AdSlot kind="native" style={styles.ad} />;
      case 'events':
        return (
          <Entrance index={index} style={columns > 1 ? [styles.item, styles.grid] : styles.item}>
            {Array.from({ length: columns }, (_, i) => {
              const event = item.items[i];
              return (
                <View key={event?.id ?? `gap-${i}`} style={styles.flex}>
                  {event ? <EventCard event={event} surface="explore" onPress={() => openEvent(event, 'explore')} testID={`explore-event-${event.id}`} /> : null}
                </View>
              );
            })}
          </Entrance>
        );
      case 'photos':
        return (
          <Entrance index={index} style={[styles.photoRow, places.stale && styles.stale]}>
            {Array.from({ length: photoColumns }, (_, i) => {
              const place = item.places[i];
              return (
                <View key={place?.id ?? `gap-${i}`} style={styles.photo}>
                  {place ? <PlacePhotoCard place={place} surface="explore" /> : null}
                </View>
              );
            })}
          </Entrance>
        );
      case 'more':
        return (
          <View style={styles.more}>
            <Button testID="explore-load-more" size="md" variant="secondary" label={t('discovery.explore.loadMore')} loading={places.loadingMore} onPress={places.loadMore} />
          </View>
        );
      case 'rest':
        return (
          <View style={[styles.rest, places.stale && styles.stale]}>
            <SectionHeader title={item.afterPhotos ? t('discovery.explore.morePlaces') : t('explore.places')} />
            <View style={styles.pad}>
              <PlaceRows places={item.places} surface="explore" />
            </View>
          </View>
        );
      case 'all':
        return (
          <View style={styles.more}>
            <Button testID="explore-all-places" size="md" variant="ghost" icon="people-outline" label={t('discovery.explore.allPlaces')} onPress={openAllPlaces} />
          </View>
        );
    }
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.fill, centred(maxWidths.feed)]}>
      <PullToRefresh refreshing={pulling} onRefresh={refresh} label={t('common.loading')}>
        {(onScroll) => (
          <Animated.FlatList
            testID="explore-list"
            data={rows}
            keyExtractor={(row: Row) => row.key}
            onScroll={onScroll}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={header}
            ListEmptyComponent={showEvents ? emptyEvents : emptyPlaces}
            ListFooterComponent={
              <View>
                {showEvents ? (
                  <PageFooter
                    show={rows.length > 0}
                    loading={events.isFetchingNextPage}
                    failed={events.isFetchNextPageError}
                    hasMore={Boolean(events.hasNextPage)}
                    onRetry={() => void events.fetchNextPage()}
                  />
                ) : null}
                {rows.length > 0 ? <AdSlot kind="banner" /> : null}
              </View>
            }
            renderItem={renderRow}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={viewability}
            onEndReached={() => {
              if (showEvents && events.hasNextPage && !events.isFetchingNextPage && !events.isFetchNextPageError) void events.fetchNextPage();
            }}
            onEndReachedThreshold={0.6}
            initialNumToRender={4}
            windowSize={9}
            contentContainerStyle={{ paddingBottom: space[5] + tabBarSpace }}
            showsVerticalScrollIndicator={false}
          />
        )}
      </PullToRefresh>
      </View>
      <FilterSheet
        visible={sheet}
        value={filters}
        categories={categories}
        today={today}
        currency={currency}
        ensureLocation={ensureLocation}
        onApply={update}
        onClose={() => setSheet(false)}
      />
      <CitySheet visible={citySheet} onClose={() => setCitySheet(false)} />
    </View>
  );
}

/** Two rows of card shapes while the gallery loads. */
function PhotoSkeletons({ columns }: { columns: number }) {
  return (
    <View style={styles.skeletons}>
      {[0, 1].map((row) => (
        <View key={row} style={styles.photoRow}>
          {Array.from({ length: columns }, (_, i) => (
            <View key={i} style={styles.photo}>
              <Skeleton height="100%" radius={22} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  header: { gap: space[4], paddingBottom: space[4] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[4], paddingTop: space[2] },
  cityLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  pad: { paddingHorizontal: space[4] },
  chips: { paddingHorizontal: space[4], gap: space[2] },
  notice: { borderRadius: radius.card, padding: space[3], gap: space[2] },
  noticeLine: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  item: { paddingHorizontal: space[4], paddingBottom: space[5] },
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: space[4] },
  photoRow: { flexDirection: 'row', gap: space[3], paddingHorizontal: space[4], paddingBottom: space[3] },
  photo: { flex: 1, aspectRatio: 4 / 5 },
  skeletons: { gap: 0 },
  stale: { opacity: 0.5 },
  more: { paddingHorizontal: space[4], paddingBottom: space[4] },
  rest: { paddingTop: space[3], paddingBottom: space[3] },
  ad: { marginHorizontal: space[4], marginBottom: space[5] },
});
