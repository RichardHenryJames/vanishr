import { useState } from 'react';
import { RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { space, type CollectionItem, type CollectionRef } from '@irl/shared';
import { api, ApiError } from '@/api/client';
import { useShownImage } from '@/api/meta';
import { queryClient } from '@/api/queryClient';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useOffline } from '@/hooks/useOffline';
import { useNearMe } from '@/location/useNearMe';
import { Entrance } from '@/motion/Entrance';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { CreditButton } from '@/ui/Credit';
import { PlaceArt } from '@/ui/PlaceArt';
import { Skeleton } from '@/ui/Skeleton';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { EventCard } from '@/cards/EventCard';
import { CommunityCard, VenueCard } from '@/cards/cards';
import { DetailScaffold } from '@/features/discovery/DetailScaffold';
import { shareUrl, usePublicUrl } from '@/features/discovery/links';
import { CardSkeletons } from '@/features/discovery/listBits';
import { collectionPreviewKey, openCommunity, openEvent, openExplore, openVenue } from '@/features/discovery/nav';
import { usePullRefresh } from '@/features/discovery/usePullRefresh';

/** A curated collection: its cover, then the curator's picks in order (events, places and communities). */
export default function CollectionScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { t, tp, lang } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const reduced = useReducedMotionPref();
  const offline = useOffline();
  const userId = useSession().user?.id ?? '';
  const { width, height } = useWindowDimensions();
  // Only a position the person already shared; opening a collection never asks for one.
  const { coords } = useNearMe();
  const query = useQuery({
    queryKey: ['collection', id, lang, userId, coords?.lat ?? null, coords?.lng ?? null],
    queryFn: () => api.collections.get(id, coords ?? undefined),
    enabled: Boolean(id),
  });
  const [preview] = useState(() => queryClient.getQueryData<CollectionRef>(collectionPreviewKey(id)));
  const head: CollectionRef | undefined = query.data ?? preview;
  const { pulling, refresh } = usePullRefresh(() => query.refetch());
  const publicLink = usePublicUrl();
  const shown = useShownImage();
  const cover = shown(head?.cover);

  const goHome = () => router.replace('/home' as Href);
  const notFound = query.error instanceof ApiError && [400, 404, 410].includes(query.error.status);
  const failed = query.isError || (query.isPaused && !query.data);
  const problem = offline ? (
    <EmptyState illustration="offline" title={t('discovery.common.offlineTitle')} body={t('discovery.common.offlineBody')} actionLabel={t('common.retry')} onAction={refresh} />
  ) : (
    <ErrorState title={t('discovery.collection.errorTitle')} onRetry={refresh} />
  );
  // Detail screens cross-fade so the cover can travel from the card.
  const options = <Stack.Screen options={{ animation: 'fade' }} />;

  if (!head || notFound) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.background }]}>
        {options}
        {notFound ? (
          <View style={styles.center}>
            <EmptyState illustration="no-results" title={t('discovery.collection.notFoundTitle')} body={t('discovery.collection.notFoundBody')} actionLabel={t('entity.goHome')} onAction={goHome} />
          </View>
        ) : failed ? (
          <View style={styles.center}>
            {problem}
            <Button variant="ghost" label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : goHome())} />
          </View>
        ) : (
          <View style={styles.loading}>
            <Skeleton height={280} radius={0} />
            <CardSkeletons count={2} />
          </View>
        )}
      </View>
    );
  }

  const items = query.data?.items;
  const surface = `collection-${head.id}`;
  const coverTag = reduced ? {} : { sharedTransitionTag: `collection-cover-${head.id}` };

  return (
    <View style={styles.fill}>
      {options}
      <DetailScaffold
        testID="collection-screen"
        title={head.title}
        heroHeight={Math.round(Math.min(width * 0.75, height * 0.45, 360))}
        hero={
          <Animated.View {...coverTag} style={StyleSheet.absoluteFill}>
            {cover ? <Img image={cover} size="lg" style={StyleSheet.absoluteFill} /> : <PlaceArt seed={head.id} categoryId="culture" style={StyleSheet.absoluteFill} />}
            <CreditButton image={cover} />
          </Animated.View>
        }
        actions={
          <IconButton
            testID="collection-share"
            icon="share-social-outline"
            label={t('common.share')}
            background={colors.surfaceRaised}
            onPress={() => void shareUrl(t('discovery.collection.share', { title: head.title }), publicLink(`/collections/${head.id}`))}
          />
        }
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refresh} tintColor={colors.violet} colors={[colors.violet]} />}>
        <View style={styles.header}>
          <Text variant="meta" tone="violet">
            {t('discovery.collection.label')}
          </Text>
          <Text variant="headline" accessibilityRole="header">
            {head.title}
          </Text>
          {head.subtitle ? (
            <Text variant="secondary" tone="secondary">
              {head.subtitle}
            </Text>
          ) : null}
          {items?.length ? (
            <Text variant="caption" tone="tertiary">
              {tp('discovery.collection.picks', items.length)}
            </Text>
          ) : null}
        </View>
        {!items ? (
          failed ? (
            problem
          ) : (
            <CardSkeletons count={2} />
          )
        ) : items.length === 0 ? (
          <EmptyState
            illustration="no-events"
            title={t('discovery.collection.emptyTitle')}
            body={t('discovery.collection.emptyBody')}
            actionLabel={t('discovery.home.explore')}
            onAction={() => openExplore()}
          />
        ) : (
          <View style={styles.list}>
            {items.map((item, index) => (
              <Entrance key={`${item.type}-${itemId(item)}`} index={index}>
                <Pick item={item} surface={surface} />
              </Entrance>
            ))}
          </View>
        )}
      </DetailScaffold>
    </View>
  );
}

function itemId(item: CollectionItem): string {
  if (item.type === 'event') return item.event.id;
  return item.type === 'venue' ? item.venue.id : item.community.id;
}

function Pick({ item, surface }: { item: CollectionItem; surface: string }) {
  if (item.type === 'event') return <EventCard testID={`pick-${item.event.id}`} event={item.event} surface={surface} onPress={() => openEvent(item.event, surface)} />;
  if (item.type === 'venue') return <VenueCard testID={`pick-${item.venue.id}`} venue={item.venue} surface={surface} onPress={() => openVenue(item.venue, surface)} />;
  return <CommunityCard testID={`pick-${item.community.id}`} community={item.community} onPress={() => openCommunity(item.community.citySlug, item.community.slug)} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', gap: space[2], padding: space[4] },
  loading: { flex: 1, gap: space[5] },
  header: { paddingHorizontal: space[4], gap: space[1] },
  list: { paddingHorizontal: space[4], gap: space[5] },
});
