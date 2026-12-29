import { useEffect, useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View, type FlatListProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type HomeSection } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useFeature } from '@/api/meta';
import { useSession } from '@/auth/session';
import { startAds } from '@/ads/ads';
import { AdSlot } from '@/ads/AdSlot';
import { useNearMe } from '@/location/useNearMe';
import { useOffline } from '@/hooks/useOffline';
import { PressableScale } from '@/motion/PressableScale';
import { PullToRefresh } from '@/motion/PullToRefresh';
import { Entrance } from '@/motion/Entrance';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { OfflineNotice, SearchPill } from '@/features/discovery/bits';
import { CitySheet } from '@/features/discovery/CitySheet';
import { cityDisplayName, useCurrentCity } from '@/features/discovery/city';
import { HomeSectionView, useHeroHeight } from '@/features/discovery/HomeSections';
import { useHomeFeed } from '@/features/discovery/useHomeFeed';
import { trackImpression } from '@/features/discovery/impressions';
import { openExplore, openHangouts, openMap, openSearch } from '@/features/discovery/nav';

type Row = { key: string; section: HomeSection } | { key: string; section: null };

/** Ads sit between sections, never first and never right after the hero. */
function withAds(sections: HomeSection[]): Row[] {
  const rows: Row[] = [];
  sections.forEach((section, i) => {
    rows.push({ key: section.id, section });
    if (i === 2 || i === 7) rows.push({ key: `ad-${i}`, section: null });
  });
  return rows;
}

const viewability = { itemVisiblePercentThreshold: 40, minimumViewTime: 500 };

const onViewable: NonNullable<FlatListProps<Row>['onViewableItemsChanged']> = ({ viewableItems }) => {
  for (const token of viewableItems) {
    const section = (token.item as Row).section;
    if (section?.kind !== 'events') continue;
    for (const event of section.items.slice(0, section.layout === 'hero' ? 1 : 3)) trackImpression('event', event.id, `home:${section.id}`);
  }
};

export default function HomeScreen() {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const session = useSession();
  const { slug, city, timezone, meta } = useCurrentCity();
  const near = useNearMe();
  const offline = useOffline();
  const feed = useHomeFeed(slug, lang, near.coords, session.user?.id ?? '');
  const [pulling, setPulling] = useState(false);
  const [citySheet, setCitySheet] = useState(false);
  const adsFlag = useFeature('ads', true);
  const hasFeed = Boolean(feed.feed);

  useEffect(() => {
    if (hasFeed) void startAds(adsFlag);
  }, [hasFeed, adsFlag]);

  const rows = useMemo(() => withAds(feed.feed?.sections ?? []), [feed.feed]);

  const refresh = () => {
    setPulling(true);
    void Promise.all([feed.refetch(), meta.refetch()]).finally(() => setPulling(false));
  };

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

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date()));
  const greeting = t(hour < 5 ? 'home.greetingNight' : hour < 12 ? 'home.greetingMorning' : hour < 17 ? 'home.greetingAfternoon' : hour < 22 ? 'home.greetingEvening' : 'home.greetingNight');
  const firstName = session.user?.displayName.trim().split(/\s+/)[0];
  const cityName = cityDisplayName(city, lang) || slug || '';
  const sample = feed.feed?.sections.some((s) => s.kind === 'events' && s.items.some((e) => e.confidence === 'demo'));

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
        <IconButton testID="home-map" icon="map-outline" label={t('discovery.home.map')} onPress={() => openMap()} background={colors.surfaceRaised} />
      </View>
      <View style={styles.pad}>
        <Text variant="headline" accessibilityRole="header">
          {firstName ? t('home.greetingName', { greeting, name: firstName }) : greeting}
        </Text>
        <SearchPill label={t('home.searchPlaceholder')} onPress={() => openSearch()} style={styles.search} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip
          testID="home-near"
          label={near.busy ? t('common.loading') : near.coords ? t('discovery.home.nearOn') : t('discovery.home.near')}
          icon={near.coords ? 'close-circle' : 'navigate-outline'}
          selected={Boolean(near.coords)}
          onPress={() => void toggleNear()}
        />
        <Chip label={t('discovery.home.today')} icon="today-outline" onPress={() => openExplore({ when: 'today' })} />
        <Chip label={t('discovery.home.weekend')} icon="sunny-outline" onPress={() => openExplore({ when: 'weekend' })} />
        <Chip label={t('discovery.home.hangouts')} icon="people-outline" onPress={() => openHangouts()} />
      </ScrollView>
      <OfflineNotice style={styles.pad} />
      {feed.feed?.curatedOnly ? (
        <Entrance>
          <View style={[styles.curated, { backgroundColor: colors.violetSoft }]}>
            <Icon name="sparkles" size={20} color={colors.violet} />
            <View style={styles.flex}>
              <Text variant="bodyStrong">{t('discovery.home.curatedTitle')}</Text>
              <Text variant="secondary" tone="secondary">
                {t('home.curatedBanner', { city: cityName })}
              </Text>
            </View>
          </View>
        </Entrance>
      ) : null}
    </View>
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
    <EmptyState
      illustration="no-events"
      title={t('home.emptyTitle')}
      body={t('home.emptyBody', { city: cityName })}
      actionLabel={t('discovery.home.explore')}
      onAction={() => openExplore()}
    />
  );

  return (
    <View style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <PullToRefresh refreshing={pulling} onRefresh={refresh} label={t('common.loading')}>
        {(onScroll) => (
          <Animated.FlatList
            testID="home-feed"
            data={rows}
            keyExtractor={(row: Row) => row.key}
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
            renderItem={({ item }: { item: Row }) =>
              item.section ? (
                <View style={styles.section}>
                  <HomeSectionView section={item.section} />
                </View>
              ) : (
                <AdSlot kind="native" style={styles.ad} />
              )
            }
            onViewableItemsChanged={onViewable}
            viewabilityConfig={viewability}
            initialNumToRender={3}
            maxToRenderPerBatch={3}
            windowSize={7}
            contentContainerStyle={{ paddingBottom: space[10] + insets.bottom }}
            showsVerticalScrollIndicator={false}
          />
        )}
      </PullToRefresh>
      <CitySheet visible={citySheet} onClose={() => setCitySheet(false)} />
    </View>
  );
}

function HomeSkeleton() {
  const hero = useHeroHeight();
  return (
    <View style={styles.skeleton}>
      <Skeleton height={hero} radius={radius.xl} />
      <Skeleton height={24} width="50%" />
      <View style={styles.skeletonRow}>
        <Skeleton height={100} width={84} />
        <Skeleton height={100} width={84} />
        <Skeleton height={100} width={84} />
        <Skeleton height={100} width={84} />
      </View>
      <Skeleton height={24} width="40%" />
      <Skeleton height={170} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  header: { gap: space[3], paddingBottom: space[5] },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4], paddingTop: space[2], gap: space[2] },
  cityButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[3], maxWidth: '75%' },
  pad: { paddingHorizontal: space[4] },
  search: { marginTop: space[3] },
  chips: { paddingHorizontal: space[4], gap: space[2] },
  curated: { flexDirection: 'row', gap: space[3], marginHorizontal: space[4], borderRadius: radius.card, padding: space[3] },
  section: { paddingBottom: space[7] },
  ad: { marginHorizontal: space[4], marginBottom: space[7] },
  footer: { paddingHorizontal: space[6], paddingBottom: space[4] },
  skeleton: { paddingHorizontal: space[4], gap: space[4] },
  skeletonRow: { flexDirection: 'row', gap: space[2], overflow: 'hidden' },
});
