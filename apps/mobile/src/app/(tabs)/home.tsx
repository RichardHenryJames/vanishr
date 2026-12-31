import { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, useWindowDimensions, View, type FlatListProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { composeHome, momentOf, offered, radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { useSession } from '@/auth/session';
import { AdSlot } from '@/ads/AdSlot';
import { useNearMe } from '@/location/useNearMe';
import { useOffline } from '@/hooks/useOffline';
import { PressableScale } from '@/motion/PressableScale';
import { PullToRefresh } from '@/motion/PullToRefresh';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { useTabBarSpace } from '@/features/shell/TabBar';
import { centred, maxWidths } from '@/ui/layout';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { CitySheet } from '@/features/discovery/CitySheet';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { CategoryTiles } from '@/features/discovery/home/CategoryTiles';
import { ComingUp } from '@/features/discovery/home/ComingUp';
import { HomeBlockView } from '@/features/discovery/home/HomeBlockView';
import { homeRows, surpriseDeck, type HomeRow, type SurprisePick } from '@/features/discovery/home/rows';
import { Spotlight, spotlightSize } from '@/features/discovery/home/Spotlight';
import { SurpriseSheet } from '@/features/discovery/home/SurpriseSheet';
import { useHomeFeed } from '@/features/discovery/useHomeFeed';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';
import { trackImpression } from '@/features/discovery/impressions';
import { openExplore, openMap, openSearch } from '@/features/discovery/nav';

const viewability = { itemVisiblePercentThreshold: 40, minimumViewTime: 500 };

const onViewable: NonNullable<FlatListProps<HomeRow>['onViewableItemsChanged']> = ({ viewableItems }) => {
  for (const token of viewableItems) {
    const row = token.item as HomeRow;
    if (row.type === 'soon') row.events.forEach((e) => trackImpression('event', e.id, 'home:soon'));
    else if (row.type === 'block' && row.block.type === 'ideas') {
      const { id, events } = row.block;
      events.slice(0, 3).forEach((e) => trackImpression('event', e.id, `home:${id}`));
    }
  }
};

export default function HomeScreen() {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const tabBarSpace = useTabBarSpace();
  const session = useSession();
  const { slug, city, timezone, meta } = useCurrentCity();
  const near = useNearMe();
  const offline = useOffline();
  const feed = useHomeFeed(slug, lang, near.coords, session.user?.id ?? '');
  const { pulling, refresh } = usePullRefresh(() => Promise.all([feed.shuffle(), meta.refetch()]));
  const [citySheet, setCitySheet] = useState(false);
  const [tab, setTab] = useState(0);
  const [surprise, setSurprise] = useState<{ open: boolean; round: number; deck: SurprisePick[] }>({ open: false, round: 0, deck: [] });

  const sections = feed.feed?.sections;
  // Tiles only for interests the city has something for.
  const offeredCategories = city?.content?.categoryIds;
  const rows = useMemo(() => {
    if (!sections) return [];
    const layout = composeHome(sections);
    return homeRows({ ...layout, categories: offered(layout.categories, offeredCategories) });
  }, [sections, offeredCategories]);

  const toggleNear = async () => {
    if (near.coords) {
      near.clear();
      return;
    }
    const coords = await near.request();
    if (!coords) {
      showToast({ message: t('home.nearMeDenied'), icon: 'location-outline', actionLabel: t('discovery.common.openSettings'), onAction: () => void Linking.openSettings() });
    }
  };

  const surpriseMe = () => {
    const deck = surpriseDeck(sections ?? []);
    if (deck.length) setSurprise((s) => ({ open: true, round: s.round + 1, deck }));
  };

  const shownCity = city ?? feed.feed?.city ?? null;
  const cityName = cityDisplayName(shownCity, lang) || slug || '';
  const zone = shownCity?.timezone ?? timezone;
  const now = new Date();
  const dateLine = new Intl.DateTimeFormat(localeTag(lang), { weekday: 'long', day: 'numeric', month: 'short', timeZone: zone }).format(now);
  const heading = cityName ? t(`discovery.home.heading.${momentOf(zone, now)}`, { city: cityName }) : 'IRL Around';
  const sample = sections?.some((s) => s.kind === 'events' && s.items.some((e) => e.confidence === 'demo'));

  const header = (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <PressableScale
          testID="home-city"
          haptic="tick"
          onPress={() => setCitySheet(true)}
          accessibilityLabel={t('discovery.city.change', { city: cityName })}
          style={[styles.cityButton, { backgroundColor: colors.surfaceRaised }]}>
          <Icon name="location" size={18} color={colors.violet} />
          <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
            {cityName || t('home.changeCity')}
          </Text>
          <Icon name="chevron-down" size={16} color={colors.textSecondary} />
        </PressableScale>
        <View style={styles.flex} />
        <IconButton testID="home-search" icon="search" label={t('home.searchPlaceholder')} onPress={() => openSearch()} background={colors.surfaceRaised} />
        <IconButton testID="home-map" icon="map-outline" label={t('discovery.home.map')} onPress={() => openMap()} background={colors.surfaceRaised} />
      </View>
      <View style={styles.pad}>
        <Text variant="label" tone="tertiary">
          {dateLine}
        </Text>
        <Text testID="home-heading" variant="headline" accessibilityRole="header" maxFontSizeMultiplier={1.5}>
          {heading}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip
          testID="home-near"
          label={near.busy ? t('common.loading') : near.coords ? t('discovery.home.nearOn') : t('discovery.home.near')}
          icon={near.coords ? 'close-circle' : 'navigate-outline'}
          selected={Boolean(near.coords)}
          onPress={() => void toggleNear()}
        />
        {sections ? <Chip testID="home-surprise" label={t('discovery.home.surprise')} icon="shuffle" onPress={surpriseMe} /> : null}
        <Chip label={t('discovery.home.today')} icon="today-outline" onPress={() => openExplore({ when: 'today' })} />
        <Chip label={t('common.tomorrow')} icon="calendar-outline" onPress={() => openExplore({ when: 'tomorrow' })} />
        <Chip label={t('discovery.home.weekend')} icon="sunny-outline" onPress={() => openExplore({ when: 'weekend' })} />
        <Chip label={t('discovery.explore.free')} icon="pricetag-outline" onPress={() => openExplore({ free: '1' })} />
      </ScrollView>
    </View>
  );

  const emptyFeed = (
    <EmptyState
      illustration="no-events"
      title={t('home.emptyTitle')}
      body={t('home.emptyBody', { city: cityName })}
      actionLabel={t('discovery.home.explore')}
      onAction={() => openExplore()}
    />
  );
  // While offline React Query pauses instead of failing, so say so rather than shimmer for ever.
  const loading = !feed.feed && !feed.isError && !offline;
  const empty = loading ? (
    <HomeSkeleton />
  ) : !feed.feed ? (
    offline ? (
      <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={refresh} />
    ) : (
      <ErrorState title={t('home.errorTitle')} body={t('home.errorBody')} onRetry={refresh} />
    )
  ) : (
    emptyFeed
  );

  const renderRow = ({ item }: { item: HomeRow }) => {
    if (item.type === 'ad') return <AdSlot kind="native" style={styles.ad} />;
    if (item.type === 'empty') return <View style={styles.row}>{emptyFeed}</View>;
    return (
      <View style={styles.row}>
        {item.type === 'spotlight' ? (
          <Spotlight spots={item.spots} />
        ) : item.type === 'categories' ? (
          <CategoryTiles categories={item.items} />
        ) : item.type === 'soon' ? (
          <ComingUp events={item.events} startPlan={item.startPlan} />
        ) : (
          <HomeBlockView block={item.block} tab={tab} onTab={setTab} />
        )}
      </View>
    );
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.fill, centred(maxWidths.feed)]}>
      <PullToRefresh refreshing={pulling} onRefresh={refresh} label={t('common.loading')}>
        {(onScroll) => (
          <Animated.FlatList
            testID="home-feed"
            data={rows}
            keyExtractor={(row: HomeRow) => row.key}
            onScroll={onScroll}
            scrollEventThrottle={16}
            ListHeaderComponent={header}
            ListEmptyComponent={empty}
            ListFooterComponent={
              sample ? (
                <Text variant="caption" tone="tertiary" align="center" style={styles.footer}>
                  {t('home.sampleNote')}
                </Text>
              ) : undefined
            }
            renderItem={renderRow}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={viewability}
            initialNumToRender={4}
            maxToRenderPerBatch={3}
            windowSize={7}
            contentContainerStyle={{ paddingBottom: space[5] + tabBarSpace }}
            showsVerticalScrollIndicator={false}
          />
        )}
      </PullToRefresh>
      </View>
      <CitySheet visible={citySheet} onClose={() => setCitySheet(false)} />
      <SurpriseSheet visible={surprise.open} round={surprise.round} deck={surprise.deck} onClose={() => setSurprise((s) => ({ ...s, open: false }))} />
    </View>
  );
}

/** The shape of the page to come: a spotlight card, the category tiles and two tickets. */
function HomeSkeleton() {
  const { width, height } = useWindowDimensions();
  const card = spotlightSize(width, height, 2);
  return (
    <View style={styles.skeleton}>
      <Skeleton height={card.height} width={card.width} radius={22} />
      <View style={styles.skeletonRow}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} height={64} width={64} radius={22} />
        ))}
      </View>
      <Skeleton height={24} width="40%" />
      <Skeleton height={96} radius={20} />
      <Skeleton height={96} radius={20} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  header: { gap: space[3], paddingBottom: space[4] },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4], paddingTop: space[2], gap: space[2] },
  cityButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[3], maxWidth: '65%' },
  pad: { paddingHorizontal: space[4] },
  chips: { paddingHorizontal: space[4], gap: space[2] },
  row: { paddingBottom: space[6] },
  ad: { marginHorizontal: space[4], marginBottom: space[6] },
  footer: { paddingHorizontal: space[6], paddingBottom: space[4] },
  skeleton: { paddingHorizontal: space[4], gap: space[4] },
  skeletonRow: { flexDirection: 'row', gap: space[2], overflow: 'hidden' },
});
