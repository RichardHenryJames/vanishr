import { StyleSheet } from 'react-native';
import { space } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { keys } from '@/features/social/kit/keys';
import { useInfinitePage } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText } from '@/features/social/kit/errors';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { CardsSkeleton, SignedOut } from '@/features/social/kit/states';

export default function Saved() {
  const { t } = useT();
  const signedIn = useSession().status === 'signedIn';
  const saved = useInfinitePage(keys.mySaved, (cursor) => api.me.saved(cursor), { enabled: signedIn });
  return (
    <Screen title={t('profile.saved')} back testID="saved">
      {!signedIn ? (
        <SignedOut />
      ) : saved.isPending ? (
        <CardsSkeleton />
      ) : saved.isError && !saved.items.length ? (
        <ErrorState title={t('social.common.errorTitle')} body={errorText(saved.error)} onRetry={() => void saved.refetch()} />
      ) : (
        <RefreshList
          data={saved.items}
          keyExtractor={(e) => e.id}
          onRefresh={() => saved.refetch()}
          onEndReached={saved.loadMore}
          loadingMore={saved.isFetchingNextPage}
          ListEmptyComponent={<EmptyState illustration="no-events" title={t('social.profile.savedEmptyTitle')} body={t('social.profile.savedEmptyBody')} actionLabel={t('social.profile.explore')} onAction={() => go('/explore')} />}
          renderItem={({ item, index }) => (
            <Entrance index={index} style={styles.item}>
              <EventCard event={item} onPress={() => go(paths.event(item.citySlug, item.slug))} />
            </Entrance>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ item: { paddingHorizontal: space[4], paddingBottom: space[5] } });
