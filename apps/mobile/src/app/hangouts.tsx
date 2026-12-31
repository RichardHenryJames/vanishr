import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { radius, space, type HangoutCard as Hangout } from '@irl/shared';
import { api } from '@/api/client';
import { useCityOptions } from '@/api/meta';
import { queryClient } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFor } from '@/theme/fonts';
import { useT } from '@/i18n/useT';
import { useSession } from '@/auth/session';
import { requireSignIn } from '@/auth/gate';
import { track } from '@/analytics/track';
import { AdSlot } from '@/ads/AdSlot';
import { useNearMe } from '@/location/useNearMe';
import { useOffline } from '@/hooks/useOffline';
import { Entrance } from '@/motion/Entrance';
import { PressableScale } from '@/motion/PressableScale';
import { PullToRefresh } from '@/motion/PullToRefresh';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { Sheet } from '@/ui/Sheet';
import { centred, maxWidths } from '@/ui/layout';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { HangoutCard } from '@/cards/cards';
import { dateParts } from '@/util/dates';
import { CitySheet } from '@/features/discovery/CitySheet';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { calendarBounds, DateCalendar } from '@/features/discovery/DateCalendar';
import { apiIcon } from '@/features/discovery/icons';
import { CardSkeletons, PageFooter } from '@/features/discovery/listBits';
import { openCreateGoing, openCreatePlan, openMap, openVenue } from '@/features/discovery/nav';
import { addDays, todayKey } from '@/features/discovery/time';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';

type Sort = 'popular' | 'distance' | 'going';
type Row = { key: string; place: Hangout } | { key: string; place: null };
const MAX_TYPES = 10;

function nextSaturday(today: string): string {
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, (6 - day + 7) % 7);
}

export default function HangoutsScreen() {
  const params = useLocalSearchParams<{ type?: string; sort?: string; city?: string; date?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const userId = useSession().user?.id ?? '';
  const [cityOverride, setCityOverride] = useState(params.city ?? null);
  const { slug, city, timezone } = useCurrentCity(cityOverride);
  const near = useNearMe();
  const offline = useOffline();
  const today = todayKey(timezone);

  const [types, setTypes] = useState<string[]>(() => (params.type ? params.type.split(',').filter(Boolean).slice(0, MAX_TYPES) : []));
  const [sort, setSort] = useState<Sort>(params.sort === 'going' || (params.sort === 'distance' && near.coords) ? (params.sort as Sort) : 'popular');
  const [date, setDate] = useState<string | null>(params.date ?? null);
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [citySheet, setCitySheet] = useState(false);
  const selectedDate = date && date >= today ? date : today;
  const saturday = nextSaturday(today);
  const tomorrow = addDays(today, 1);

  useEffect(() => {
    track('hangouts_view', { surface: 'hangouts' });
  }, []);

  // The "I'm going" flow is another screen; refresh the cards' going state when it closes.
  const quickGoing = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!quickGoing.current) return;
      quickGoing.current = false;
      void queryClient.invalidateQueries({ queryKey: ['hangouts'] });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
    }, []),
  );

  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  const query = {
    city: slug ?? '',
    type: types.length ? types.join(',') : undefined,
    sort,
    date: selectedDate,
    q: q || undefined,
    ...(near.coords ?? {}),
  };
  const places = useInfiniteQuery({
    queryKey: ['hangouts', lang, userId, query],
    queryFn: ({ pageParam }) => api.hangouts.list({ ...query, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(slug),
  });

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = (places.data?.pages.flatMap((p) => p.items) ?? []).map((place) => ({ key: place.id, place }));
    if (out.length > 6) out.splice(6, 0, { key: 'ad', place: null });
    return out;
  }, [places.data]);

  const chooseSort = async (next: Sort) => {
    if (next === 'distance' && !near.coords) {
      const coords = await near.request();
      if (!coords) {
        showToast({ message: t('discovery.filters.needsLocation'), icon: 'location-outline', actionLabel: t('discovery.common.openSettings'), onAction: () => void Linking.openSettings() });
        return;
      }
    }
    setSort(next);
  };

  const toggleType = (id: string) => setTypes((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(-MAX_TYPES)));

  const { pulling, refresh } = usePullRefresh(() => places.refetch());

  const cityName = cityDisplayName(city, lang);
  const { venueTypes } = useCityOptions(slug, types);
  const bounds = calendarBounds(today);
  const custom = selectedDate !== today && selectedDate !== tomorrow && selectedDate !== saturday;

  const header = (
    <View style={styles.header}>
      <Text variant="secondary" tone="secondary" style={styles.pad}>
        {t('discovery.hangouts.subtitle', { city: cityName })}
      </Text>
      <View style={[styles.search, { backgroundColor: colors.surfaceRaised, borderColor: focused ? colors.violet : colors.border }]}>
        <Icon name="search" size={18} color={colors.textSecondary} />
        <TextInput
          testID="hangouts-search"
          value={input}
          onChangeText={setInput}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={t('discovery.hangouts.search')}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={t('discovery.hangouts.search')}
          returnKeyType="search"
          cursorColor={colors.violet}
          selectionColor={colors.violet}
          maxLength={100}
          maxFontSizeMultiplier={1.4}
          style={[styles.input, { color: colors.text, fontFamily: fontFor(lang, 600) }]}
        />
        {input ? <IconButton icon="close-circle" color={colors.textTertiary} label={t('discovery.search.clear')} onPress={() => setInput('')} /> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip testID="type-all" label={t('discovery.hangouts.allTypes')} icon="apps-outline" selected={types.length === 0} onPress={() => setTypes([])} />
        {venueTypes.map((type) => (
          <Chip key={type.id} testID={`type-${type.id}`} label={type.names[lang]} icon={apiIcon(type.icon)} selected={types.includes(type.id)} onPress={() => toggleType(type.id)} />
        ))}
      </ScrollView>
      <View style={styles.pad}>
        <SegmentedControl<Sort>
          accessibilityLabel={t('discovery.hangouts.sortLabel')}
          segments={[
            { value: 'popular', label: t('discovery.hangouts.sortPopular') },
            { value: 'distance', label: t('discovery.hangouts.sortNearest') },
            { value: 'going', label: t('discovery.hangouts.sortGoing') },
          ]}
          value={sort}
          onChange={(v) => void chooseSort(v)}
        />
      </View>
      <View style={styles.dateRow}>
        <Text variant="meta" tone="secondary" style={styles.dateLabel}>
          {t('discovery.hangouts.date')}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateChips}>
          <Chip label={t('common.today')} selected={selectedDate === today} onPress={() => setDate(today)} />
          <Chip label={t('common.tomorrow')} selected={selectedDate === tomorrow} onPress={() => setDate(tomorrow)} />
          {saturday !== today && saturday !== tomorrow ? <Chip label={dateParts(saturday, lang).weekday} selected={selectedDate === saturday} onPress={() => setDate(saturday)} /> : null}
          <Chip
            testID="hangouts-date"
            icon="calendar-outline"
            label={custom ? dateParts(selectedDate, lang).long : t('discovery.hangouts.pickDate')}
            selected={custom}
            onPress={() => setCalendar(true)}
          />
        </ScrollView>
      </View>
    </View>
  );

  const empty =
    places.isPending && !offline ? (
      <CardSkeletons />
    ) : places.isError || (places.isPending && offline) ? (
      offline ? (
        <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={refresh} />
      ) : (
        <ErrorState title={t('discovery.hangouts.errorTitle')} onRetry={refresh} />
      )
    ) : sort === 'going' && !q && !types.length ? (
      <EmptyState
        illustration="nobody-going"
        title={t('discovery.hangouts.nobodyTitle')}
        body={t('discovery.hangouts.nobodyBody')}
        actionLabel={t('discovery.hangouts.showPopular')}
        onAction={() => setSort('popular')}
      />
    ) : (
      <EmptyState
        illustration="no-results"
        title={t('discovery.hangouts.emptyTitle')}
        body={t('discovery.hangouts.emptyBody')}
        actionLabel={t('discovery.explore.clearFilters')}
        onAction={() => {
          setTypes([]);
          setInput('');
          setSort('popular');
        }}
      />
    );

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.fill, centred(maxWidths.column)]}>
      <View style={styles.titleRow}>
        <IconButton icon="arrow-back" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home' as Href))} />
        <Text variant="section" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
          {t('discovery.hangouts.title')}
        </Text>
        <PressableScale haptic="tick" onPress={() => setCitySheet(true)} accessibilityLabel={t('discovery.city.change', { city: cityName })} style={[styles.cityPill, { backgroundColor: colors.surfaceRaised }]}>
          <Icon name="location-outline" size={16} color={colors.violet} />
          <Text variant="meta" numberOfLines={1} style={styles.shrink}>
            {cityName}
          </Text>
        </PressableScale>
        <IconButton icon="map-outline" label={t('discovery.map.title')} onPress={() => openMap({ mode: 'places' })} />
      </View>
      <PullToRefresh refreshing={pulling} onRefresh={refresh} label={t('common.loading')}>
        {(onScroll) => (
          <Animated.FlatList
            testID="hangouts-list"
            data={rows}
            keyExtractor={(row: Row) => row.key}
            onScroll={onScroll}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListHeaderComponent={header}
            ListEmptyComponent={empty}
            ListFooterComponent={
              <PageFooter
                show={rows.length > 0}
                loading={places.isFetchingNextPage}
                failed={places.isFetchNextPageError}
                hasMore={Boolean(places.hasNextPage)}
                onRetry={() => void places.fetchNextPage()}
              />
            }
            renderItem={({ item, index }: { item: Row; index: number }) => {
              const place = item.place;
              return place ? (
                <Entrance index={index} style={styles.item}>
                  <HangoutCard
                    hangout={place}
                    surface="hangouts"
                    testID={`hangout-${place.id}`}
                    onPress={() => openVenue(place, 'hangouts', selectedDate === today ? undefined : selectedDate)}
                    onGoing={() =>
                      requireSignIn('going', () => {
                        quickGoing.current = true;
                        openCreateGoing({ venueId: place.id, date: selectedDate });
                      })
                    }
                    onMakePlan={() => openCreatePlan({ venueId: place.id, date: place.viewerDate ?? selectedDate })}
                  />
                </Entrance>
              ) : (
                <AdSlot kind="native" style={styles.ad} />
              );
            }}
            onEndReached={() => {
              if (places.hasNextPage && !places.isFetchingNextPage && !places.isFetchNextPageError) void places.fetchNextPage();
            }}
            onEndReachedThreshold={0.6}
            initialNumToRender={4}
            windowSize={9}
            contentContainerStyle={{ paddingBottom: insets.bottom + space[8] }}
            showsVerticalScrollIndicator={false}
          />
        )}
      </PullToRefresh>
      </View>
      <Sheet visible={calendar} onClose={() => setCalendar(false)} title={t('discovery.hangouts.pickDate')}>
        <View style={[styles.calendar, { borderRadius: radius.card }]}>
          <DateCalendar
            value={selectedDate}
            min={bounds.min}
            max={bounds.max}
            onSelect={(next) => {
              setDate(next);
              setCalendar(false);
            }}
          />
        </View>
      </Sheet>
      <CitySheet visible={citySheet} onClose={() => setCitySheet(false)} onPicked={(next) => setCityOverride(next.slug)} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[2], minHeight: 56 },
  cityPill: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[3], maxWidth: 140 },
  header: { gap: space[3], paddingBottom: space[4] },
  pad: { paddingHorizontal: space[4] },
  search: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginHorizontal: space[4], borderWidth: 1.5, borderRadius: radius.pill, paddingLeft: space[4], minHeight: 48 },
  input: { flex: 1, minHeight: 46, fontSize: 16, paddingVertical: 0 },
  chips: { paddingHorizontal: space[4], gap: space[2] },
  dateRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: space[4], gap: space[2] },
  dateLabel: { maxWidth: 90 },
  dateChips: { gap: space[2], paddingRight: space[4] },
  item: { paddingHorizontal: space[4], paddingBottom: space[5] },
  ad: { marginHorizontal: space[4], marginBottom: space[5] },
  calendar: { paddingBottom: space[2] },
});
