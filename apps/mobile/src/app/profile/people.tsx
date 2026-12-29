import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { space, type Page, type UserSummary } from '@irl/shared';
import { api } from '@/api/client';
import { session, useSession } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { UserRow } from '@/cards/cards';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { keys } from '@/features/social/kit/keys';
import { useInfinitePage } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText, failToast } from '@/features/social/kit/errors';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { RowsSkeleton, SignedOut } from '@/features/social/kit/states';
import { unblockUser } from '@/features/social/kit/block';
import { FollowButton } from '@/features/social/profile/FollowButton';

type Mode = 'followers' | 'following' | 'requests' | 'blocked';

/** Ids of the people I follow (first 200), so lists can show the right button. */
function useMyFollowing(meId: string | undefined) {
  return useQuery({
    queryKey: ['people', meId, 'followingIds'],
    enabled: Boolean(meId),
    staleTime: 60_000,
    queryFn: async () => {
      const ids = new Set<string>();
      let cursor: string | undefined;
      for (let page = 0; page < 4; page++) {
        const result: Page<UserSummary> = await api.request<Page<UserSummary>>('GET', `/v1/users/${encodeURIComponent(meId!)}/following`, { query: { limit: 50, cursor } });
        result.items.forEach((u) => ids.add(u.id));
        if (!result.nextCursor) break;
        cursor = result.nextCursor;
      }
      return ids;
    },
  });
}

export default function People() {
  const params = useLocalSearchParams<{ userId: string; mode?: Mode; username?: string }>();
  const { status, user } = useSession();
  const { t } = useT();
  const [mode, setMode] = useState<Mode>(params.mode ?? 'followers');
  const userId = params.userId ?? user?.id ?? '';
  const title =
    mode === 'requests' ? t('social.profile.requestsTitle') : mode === 'blocked' ? t('social.profile.blockedTitle') : params.username ? `@${params.username}` : t('social.profile.followersTitle');

  return (
    <Screen title={title} back testID="people">
      {status !== 'signedIn' ? (
        <SignedOut />
      ) : (
        <>
          {mode === 'followers' || mode === 'following' ? (
            <SegmentedControl<Mode>
              style={styles.tabs}
              value={mode}
              onChange={setMode}
              segments={[
                { value: 'followers', label: t('social.profile.followersTitle') },
                { value: 'following', label: t('social.profile.followingTitle') },
              ]}
            />
          ) : null}
          {mode === 'blocked' ? <Blocked /> : mode === 'requests' ? <Requests /> : <Follows key={mode} userId={userId} mode={mode} />}
        </>
      )}
    </Screen>
  );
}

function Follows({ userId, mode }: { userId: string; mode: 'followers' | 'following' }) {
  const { t } = useT();
  const me = useSession().user;
  const list = useInfinitePage(keys.people(userId, mode), (cursor) => (mode === 'followers' ? api.users.followers(userId, cursor) : api.users.following(userId, cursor)));
  const mine = useMyFollowing(me?.id);
  if (list.isPending) return <RowsSkeleton />;
  if (list.isError && !list.items.length) return <ErrorState title={t('social.common.errorTitle')} body={errorText(list.error)} onRetry={() => void list.refetch()} />;
  return (
    <RefreshList
      data={list.items}
      extraData={mine.data}
      keyExtractor={(u) => u.id}
      onRefresh={() => Promise.all([list.refetch(), mine.refetch()])}
      onEndReached={list.loadMore}
      loadingMore={list.isFetchingNextPage}
      ListEmptyComponent={
        <EmptyState
          illustration="no-communities"
          title={t('social.profile.peopleEmptyTitle')}
          body={userId !== me?.id ? t('social.profile.hidden') : mode === 'followers' ? t('social.profile.followersEmptyBody') : t('social.profile.followingEmptyBody')}
        />
      }
      renderItem={({ item, index }) => (
        <Entrance index={index} style={styles.row}>
          <UserRow
            user={item}
            onPress={() => go(paths.user(item.username))}
            trailing={
              item.id !== me?.id && mine.data ? (
                <FollowButton userId={item.id} name={item.displayName} following={mine.data.has(item.id) ? 'accepted' : 'none'} style={styles.follow} />
              ) : undefined
            }
          />
        </Entrance>
      )}
    />
  );
}

function Requests() {
  const { t } = useT();
  const client = useQueryClient();
  const requests = useQuery({ queryKey: keys.followRequests, queryFn: () => api.me.followRequests() });
  const answer = useMutation({
    mutationFn: ({ user, accept }: { user: UserSummary; accept: boolean }) => api.me.answerFollowRequest(user.id, accept),
    onMutate: ({ user }) => {
      const previous = client.getQueryData<UserSummary[]>(keys.followRequests);
      client.setQueryData<UserSummary[]>(keys.followRequests, (list) => list?.filter((u) => u.id !== user.id));
      return { previous };
    },
    onSuccess: (_d, { user, accept }) => {
      if (accept) {
        haptics.success();
        showToast({ message: t('social.activity.requestAccepted', { name: user.displayName }), icon: 'checkmark-circle' });
      }
      void session.refreshUser();
      void client.invalidateQueries({ queryKey: ['people'] });
      void client.invalidateQueries({ queryKey: keys.notifications });
    },
    onError: (error, variables, context) => {
      client.setQueryData(keys.followRequests, context?.previous);
      failToast(error, () => answer.mutate(variables));
    },
  });

  if (requests.isPending) return <RowsSkeleton />;
  if (requests.isError) return <ErrorState title={t('social.common.errorTitle')} body={errorText(requests.error)} onRetry={() => void requests.refetch()} />;
  return (
    <RefreshList
      data={requests.data}
      keyExtractor={(u) => u.id}
      onRefresh={() => requests.refetch()}
      itemLayoutAnimation={LinearTransition}
      ListEmptyComponent={<EmptyState illustration="no-activity" title={t('social.profile.peopleEmptyTitle')} body={t('social.profile.requestsEmptyBody')} />}
      renderItem={({ item }) => (
        <Animated.View exiting={FadeOut} style={styles.row}>
          <UserRow
            user={item}
            onPress={() => go(paths.user(item.username))}
            trailing={
              <View style={styles.actions}>
                <Button testID={`accept-${item.username}`} size="md" label={t('social.profile.accept')} onPress={() => answer.mutate({ user: item, accept: true })} />
                <IconButton icon="close" label={`${t('social.profile.decline')}: ${item.displayName}`} onPress={() => answer.mutate({ user: item, accept: false })} />
              </View>
            }
          />
        </Animated.View>
      )}
    />
  );
}

function Blocked() {
  const { t } = useT();
  const client = useQueryClient();
  const blocks = useQuery({ queryKey: keys.blocks, queryFn: () => api.me.blocks() });
  const [busy, setBusy] = useState<string | null>(null);
  if (blocks.isPending) return <RowsSkeleton />;
  if (blocks.isError) return <ErrorState title={t('social.common.errorTitle')} body={errorText(blocks.error)} onRetry={() => void blocks.refetch()} />;
  return (
    <RefreshList
      data={blocks.data}
      extraData={busy}
      keyExtractor={(u) => u.id}
      onRefresh={() => blocks.refetch()}
      ListEmptyComponent={<EmptyState illustration="no-activity" title={t('social.profile.peopleEmptyTitle')} body={t('social.profile.blockedEmptyBody')} />}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <UserRow
            user={item}
            trailing={
              <Button
                size="md"
                variant="secondary"
                label={t('social.profile.unblock')}
                loading={busy === item.id}
                onPress={() => {
                  setBusy(item.id);
                  void unblockUser({ id: item.id, name: item.displayName }).then((ok) => {
                    setBusy(null);
                    if (ok) client.setQueryData<UserSummary[]>(keys.blocks, (list) => list?.filter((u) => u.id !== item.id));
                  });
                }}
              />
            }
          />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  tabs: { marginHorizontal: space[4], marginBottom: space[2] },
  row: { paddingHorizontal: space[4] },
  follow: { minWidth: 120 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
});
