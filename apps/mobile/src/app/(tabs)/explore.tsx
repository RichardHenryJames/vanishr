import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, type FlatListProps } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { radius, space, type CategoryChip, type EventCard as Event, type VenueSummary } from '@irl/shared';
import { api } from '@/api/client';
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
import { Icon, type IconName } from '@/ui/Icon';
import { useTabBarSpace } from '@/features/shell/TabBar';
import { centred, maxWidths, useColumns } from '@/ui/layout';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { EventCard } from '@/cards/EventCard';
import { VenueCard } from '@/cards/cards';
import { dateParts } from '@/util/dates';
import { SearchPill } from '@/features/discovery/bits';
import { CategoryStrip } from '@/features/discovery/CategoryStrip';
import { CitySheet } from '@/features/discovery/CitySheet';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { FilterSheet } from '@/features/discovery/FilterSheet';
import { activeCount, filtersFromParams, NO_FILTERS, toEventQuery, type EventFilters, type WhenFilter } from '@/features/discovery/filters';
import { trackImpression } from '@/features/discovery/impressions';
import { CardSkeletons, PageFooter } from '@/features/discovery/listBits';
import { openEvent, openHangouts, openMap, openSearch, openVenue, type ExploreParams } from '@/features/discovery/nav';
import { todayKey } from '@/features/discovery/time';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';

type Segment = 'events' | 'places';
type Item = { key: string; event: Event } | { key: string; venue: VenueSummary };
/** One list row holds one card on phones and several side by side on wide screens. */
type Row = { key: string; items: Item[] } | { key: string; ad: true };

const onViewable: NonNullable<FlatListProps<Row>['onViewableItemsChanged']> = ({ viewableItems }) => {
  for (const token of viewableItems) {
    const row = token.item as Row;
    if ('items' in row) row.items.forEach((item) => 'event' in item && trackImpression('event', item.event.id, 'explore'));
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
  const { slug, city, timezone, currency, meta } = useCurrentCity();
  const near = useNearMe();
  const offline = useOffline();
  const [filters, setFilters] = useState<EventFilters>(() => filtersFromParams(params));
  const [segment, setSegment] = useState<Segment>(params.segment === 'places' ? 'places' : 'events');
  const [sheet, setSheet] = useState(false);
  const [citySheet, setCitySheet] = useState(false);
  const [appliedAt, setAppliedAt] = useState(params.at);

  // A shortcut from Home (categories, "see all") re-applies its filters even if this tab is already mounted.
  if (params.at !== appliedAt) {
    setAppliedAt(params.at);
    setFilters(filtersFromParams(params));
    setSegment(params.segment === 'places' ? 'places' : 'events');
  }

  const categories = useMemo<CategoryChip[]>(
    () => (meta.data?.categories ?? []).map((c) => ({ id: c.id, name: c.names[lang], color: c.color, icon: c.icon })),
    [meta.data, lang],
  );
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
  const filtered = count > 0;
  // Nothing scheduled yet (production starts this way): show places instead of an empty list.
  const meanwhile = segment === 'events' && count === (filters.category ? 1 : 0) && events.data?.pages[0]?.items.length === 0;
  const showEvents = segment === 'events' && !meanwhile;

  const placeQuery = { city: slug ?? undefined, category: filters.category ?? undefined, ...(near.coords ?? {}), ...(near.coords && filters.radiusKm ? { radiusKm: filters.radiusKm } : {}) };
  const places = useInfiniteQuery({
    queryKey: ['explore-places', lang, placeQuery],
    queryFn: ({ pageParam }) => api.venues.list({ ...placeQuery, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !showEvents && Boolean(slug),
  });

  const list = showEvents ? events : places;
  const columns = useColumns();

  const rows = useMemo<Row[]>(() => {
    const items: Item[] = showEvents
      ? (events.data?.pages.flatMap((p) => p.items) ?? []).map((event) => ({ key: event.id, event }))
      : (places.data?.pages.flatMap((p) => p.items) ?? []).map((venue) => ({ key: venue.id, venue }));
    const out: Row[] = [];
    for (let i = 0; i < items.length; i += columns) out.push({ key: items[i]!.key, items: items.slice(i, i + columns) });
    if (items.length > 4) out.splice(Math.ceil(4 / columns), 0, { key: 'ad', ad: true });
    return out;
  }, [showEvents, events.data, places.data, columns]);

  const card = (item: Item) =>
    'event' in item ? (
      <EventCard event={item.event} surface="explore" onPress={() => openEvent(item.event, 'explore')} testID={`explore-event-${item.event.id}`} />
    ) : (
      <VenueCard venue={item.venue} surface="explore" onPress={() => openVenue(item.venue, 'explore')} />
    );

  const ensureLocation = async () => Boolean(near.coords ?? (await near.request()));
  // The map opens with the same choices as the list.
  const openFilteredMap = () =>
    openMap({
      mode: segment === 'places' ? 'places' : undefined,
      category: filters.category ?? undefined,
      when: filters.date ? undefined : (filters.when ?? undefined),
      date: filters.date ?? undefined,
      free: filters.free ? '1' : undefined,
      priceMax: filters.priceMax ?? undefined,
    });
  const update = (patch: Partial<EventFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const quick = (when: WhenFilter) => update({ when: filters.when === when && !filters.date ? null : when, date: null });

  const { pulling, refresh } = usePullRefresh(() => (meanwhile ? Promise.all([events.refetch(), places.refetch()]) : list.refetch()));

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
        <IconButton testID="explore-map" icon="map-outline" label={t('discovery.explore.mapTitle')} onPress={openFilteredMap} background={colors.surfaceRaised} />
      </View>
      <View style={styles.pad}>
        <SearchPill label={t('explore.searchPlaceholder', { city: cityDisplayName(city, lang) })} onPress={() => openSearch()} />
      </View>
      {categories.length ? (
        <CategoryStrip rows={2} categories={categories} selected={filters.category} onPress={(id) => update({ category: filters.category === id ? null : id })} />
      ) : null}
      <View style={[styles.pad, styles.features]}>
        <Feature icon="people" title={t('discovery.explore.hangoutsTitle')} body={t('discovery.explore.hangoutsBody')} colors={[colors.violet, '#6E57E0']} onPress={() => openHangouts()} />
        <Feature icon="map" title={t('discovery.explore.mapTitle')} body={t('discovery.explore.mapBody')} colors={['#2F9E8F', '#1F6F65']} onPress={openFilteredMap} />
      </View>
      <View style={styles.pad}>
        <SegmentedControl
          accessibilityLabel={t('discovery.explore.segment')}
          segments={[
            { value: 'events', label: t('explore.events') },
            { value: 'places', label: t('explore.places') },
          ]}
          value={segment}
          onChange={setSegment}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip
          testID="explore-filters"
          icon="options-outline"
          label={count ? t('discovery.common.filtersCount', { count }) : t('discovery.common.filters')}
          selected={count > 0}
          onPress={() => setSheet(true)}
        />
        {segment === 'events' ? (
          <>
            {filters.date ? <Chip icon="close" label={dateParts(filters.date, lang).long} selected onPress={() => update({ date: null })} /> : null}
            <Chip testID="explore-today" label={t('common.today')} selected={!filters.date && filters.when === 'today'} onPress={() => quick('today')} />
            <Chip label={t('common.tomorrow')} selected={!filters.date && filters.when === 'tomorrow'} onPress={() => quick('tomorrow')} />
            <Chip label={t('common.weekend')} selected={!filters.date && filters.when === 'weekend'} onPress={() => quick('weekend')} />
            <Chip label={t('discovery.explore.free')} selected={filters.free} onPress={() => update({ free: !filters.free, priceMax: null })} />
          </>
        ) : null}
        {filtered ? <Chip icon="refresh" label={t('discovery.explore.clearFilters')} onPress={() => setFilters(NO_FILTERS)} /> : null}
      </ScrollView>
      {meanwhile ? (
        <View style={styles.pad}>
          <Text variant="section" accessibilityRole="header">
            {t('explore.noneYetTitle')}
          </Text>
          <Text variant="secondary" tone="secondary">
            {t('explore.noneYetBody')}
          </Text>
        </View>
      ) : null}
    </View>
  );

  const empty =
    list.isPending && !offline ? (
      <CardSkeletons />
    ) : list.isError || (list.isPending && offline) ? (
      offline ? (
        <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={refresh} />
      ) : (
        <ErrorState title={t('explore.errorTitle')} onRetry={refresh} />
      )
    ) : (
      <EmptyState
        illustration={filtered ? 'no-results' : 'no-events'}
        title={segment === 'events' ? t('explore.emptyTitle') : t('explore.placesEmptyTitle')}
        body={segment === 'events' ? t('explore.emptyBody') : t('explore.placesEmptyBody')}
        actionLabel={filtered ? t('discovery.explore.clearFilters') : t('discovery.explore.hangoutsTitle')}
        onAction={filtered ? () => setFilters(NO_FILTERS) : () => openHangouts()}
      />
    );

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
            ListEmptyComponent={empty}
            ListFooterComponent={
              <View>
                <PageFooter
                  show={rows.length > 0}
                  loading={list.isFetchingNextPage}
                  failed={list.isFetchNextPageError}
                  hasMore={Boolean(list.hasNextPage)}
                  onRetry={() => void list.fetchNextPage()}
                />
                {rows.length > 0 ? <AdSlot kind="banner" /> : null}
              </View>
            }
            renderItem={({ item, index }: { item: Row; index: number }) =>
              'ad' in item ? (
                <AdSlot kind="native" style={styles.ad} />
              ) : (
                <Entrance index={index} style={columns > 1 ? [styles.item, styles.grid] : styles.item}>
                  {columns > 1
                    ? Array.from({ length: columns }, (_, i) => (
                        <View key={item.items[i]?.key ?? `gap-${i}`} style={styles.flex}>
                          {item.items[i] ? card(item.items[i]) : null}
                        </View>
                      ))
                    : card(item.items[0]!)}
                </Entrance>
              )
            }
            onViewableItemsChanged={onViewable}
            viewabilityConfig={viewability}
            onEndReached={() => {
              if (list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError) void list.fetchNextPage();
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
        onApply={setFilters}
        onClose={() => setSheet(false)}
      />
      <CitySheet visible={citySheet} onClose={() => setCitySheet(false)} />
    </View>
  );
}

function Feature({ icon, title, body, colors, onPress }: { icon: IconName; title: string; body: string; colors: [string, string]; onPress: () => void }) {
  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.feature}>
      <PressableScale kind="card" haptic="tick" onPress={onPress} accessibilityLabel={`${title}. ${body}`}>
        <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.featureBody}>
          <Icon name={icon} size={24} color="#FFFFFF" />
          <Text variant="subsection" style={styles.white}>
            {title}
          </Text>
          <Text variant="caption" style={styles.white} numberOfLines={2}>
            {body}
          </Text>
        </LinearGradient>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  header: { gap: space[4], paddingBottom: space[4] },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4], paddingTop: space[2] },
  cityLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  pad: { paddingHorizontal: space[4] },
  features: { flexDirection: 'row', gap: space[3] },
  feature: { flex: 1 },
  featureBody: { borderRadius: radius.card, padding: space[3], gap: 2, minHeight: 104 },
  white: { color: '#FFFFFF' },
  chips: { paddingHorizontal: space[4], gap: space[2] },
  item: { paddingHorizontal: space[4], paddingBottom: space[5] },
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: space[4] },
  ad: { marginHorizontal: space[4], marginBottom: space[5] },
});
