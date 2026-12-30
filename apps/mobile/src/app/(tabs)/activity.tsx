import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { radius, space, type AppNotification, type Invitation, type Page } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { routeForTarget } from '@/linking/parse';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { useTabBarSpace } from '@/features/shell/TabBar';
import { IconButton } from '@/ui/IconButton';
import { AvatarStack } from '@/ui/Avatar';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { keys } from '@/features/social/kit/keys';
import { useActivePoll, useInfinitePage } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText, failToast, isStatus } from '@/features/social/kit/errors';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { RowsSkeleton, SignedOut } from '@/features/social/kit/states';
import { useConfetti } from '@/features/social/kit/Confetti';
import { InvitationCard, NotificationRow } from '@/features/social/activity/rows';

type Row =
  | { type: 'requests' }
  | { type: 'header'; key: string; title: string }
  | { type: 'invitation'; invitation: Invitation }
  | { type: 'notification'; item: AppNotification }
  | { type: 'empty' };

type NotificationPages = InfiniteData<Page<AppNotification>>;

function section(iso: string, now: Date): 'today' | 'thisWeek' | 'earlier' {
  const at = new Date(iso);
  if (at.toDateString() === now.toDateString()) return 'today';
  return now.getTime() - at.getTime() < 7 * 86_400_000 ? 'thisWeek' : 'earlier';
}

export default function ActivityTab() {
  const { t } = useT();
  const signedIn = useSession().status === 'signedIn';
  if (!signedIn) {
    return (
      <Screen title={t('activity.title')} testID="activity">
        <SignedOut title={t('activity.signInTitle')} body={t('activity.signInBody')} />
      </Screen>
    );
  }
  return <Activity />;
}

function Activity() {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const tabBarSpace = useTabBarSpace();
  const client = useQueryClient();
  const poll = useActivePoll(30_000);
  const notifications = useInfinitePage(keys.notifications, (cursor) => api.notifications.list({ cursor }), { refetchInterval: poll });
  const invitations = useQuery({ queryKey: keys.invitations, queryFn: () => api.me.invitations(), refetchInterval: poll });
  const requests = useQuery({ queryKey: keys.followRequests, queryFn: () => api.me.followRequests() });
  const unreadChats = useQuery({ queryKey: keys.unreadChats, queryFn: () => api.conversations.unreadCount(), refetchInterval: poll });
  const { celebrate, confetti } = useConfetti();
  const [now, setNow] = useState(() => new Date());

  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      void client.invalidateQueries({ queryKey: keys.notifications });
      void client.invalidateQueries({ queryKey: keys.invitations });
      void client.invalidateQueries({ queryKey: keys.followRequests });
      void client.invalidateQueries({ queryKey: keys.unread });
      void client.invalidateQueries({ queryKey: keys.unreadChats });
    }, [client]),
  );

  const hasUnread = notifications.items.some((n) => !n.readAt);
  const pending = (invitations.data?.items ?? []).filter((i) => i.status === 'pending');

  const markPagesRead = (ids: string[] | 'all') => {
    const at = new Date().toISOString();
    client.setQueryData<NotificationPages>(keys.notifications, (data) =>
      data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((n) => (!n.readAt && (ids === 'all' || ids.includes(n.id)) ? { ...n, readAt: at } : n)) })) } : data,
    );
    client.setQueryData<{ count: number }>(keys.unread, (d) => ({ count: ids === 'all' ? 0 : Math.max(0, (d?.count ?? 0) - ids.length) }));
  };

  const markRead = useMutation({
    mutationFn: (ids: string[] | 'all') => api.notifications.markRead(ids === 'all' ? { all: true } : { ids }),
    onMutate: markPagesRead,
    onError: (error, ids) => {
      void client.invalidateQueries({ queryKey: keys.notifications });
      if (ids === 'all') failToast(error, () => markRead.mutate(ids));
    },
  });

  const open = (item: AppNotification) => {
    if (!item.readAt) markRead.mutate([item.id]);
    if (item.type === 'follow_request') {
      go(paths.people('', 'requests'));
      return;
    }
    const path = routeForTarget(item.target);
    if (path !== '/activity') go(path);
  };

  const answer = useMutation({
    mutationFn: ({ invitation, accept }: { invitation: Invitation; accept: boolean }) => (accept ? api.invitations.accept(invitation.id) : api.invitations.decline(invitation.id)),
    onSuccess: (_d, { invitation, accept }) => {
      client.setQueryData<Page<Invitation>>(keys.invitations, (d) => (d ? { ...d, items: d.items.filter((i) => i.id !== invitation.id) } : d));
      void client.invalidateQueries({ queryKey: keys.notifications });
      void client.invalidateQueries({ queryKey: keys.myPlans });
      void client.invalidateQueries({ queryKey: keys.myCommunities });
      if (!accept) {
        haptics.toggle();
        showToast({ message: tNow('social.activity.declined'), icon: 'close-circle' });
        return;
      }
      celebrate();
      if (invitation.plan) {
        track('plan_joined', { entityType: 'plan', entityId: invitation.plan.id });
        go(`${paths.plan(invitation.plan.id)}?joined=1`);
      } else if (invitation.community) {
        track('community_joined', { entityType: 'community', entityId: invitation.community.id });
        showToast({ message: tNow('social.community.welcome', { name: invitation.community.name }), icon: 'sparkles' });
        void client.invalidateQueries({ queryKey: ['community'] });
      } else showToast({ message: tNow('social.activity.accepted'), icon: 'checkmark-circle' });
    },
    onError: (error, variables) => {
      void client.invalidateQueries({ queryKey: keys.invitations });
      if (isStatus(error, 409) || isStatus(error, 410) || isStatus(error, 404)) {
        haptics.warning();
        showToast({ message: tNow('social.activity.expired'), icon: 'time' });
        return;
      }
      failToast(error, () => answer.mutate(variables), errorText(error));
    },
  });

  const openInvitation = (invitation: Invitation) => {
    if (invitation.plan) go(paths.plan(invitation.plan.id));
    else if (invitation.event) go(paths.event(invitation.event.citySlug, invitation.event.slug));
    else if (invitation.community) go(paths.community(invitation.community.citySlug, invitation.community.slug));
  };

  const rows: Row[] = [];
  if (requests.data?.length) rows.push({ type: 'requests' });
  if (pending.length) {
    rows.push({ type: 'header', key: 'invitations', title: t('social.activity.invitations') });
    pending.forEach((invitation) => rows.push({ type: 'invitation', invitation }));
  }
  let last: string | null = null;
  for (const item of notifications.items) {
    const group = section(item.createdAt, now);
    if (group !== last) {
      rows.push({ type: 'header', key: group, title: t(`social.activity.${group}`) });
      last = group;
    }
    rows.push({ type: 'notification', item });
  }
  if (!notifications.items.length && !pending.length && !requests.data?.length) rows.push({ type: 'empty' });

  const right = (
    <View style={styles.headerRight}>
      {hasUnread ? <IconButton icon="checkmark-done" testID="activity-mark-all" label={t('activity.markAllRead')} onPress={() => markRead.mutate('all')} /> : null}
      <IconButton icon="chatbubbles-outline" testID="activity-inbox" label={t('social.activity.messages')} badge={unreadChats.data?.conversations || undefined} onPress={() => go('/inbox')} />
    </View>
  );

  return (
    <Screen title={t('activity.title')} right={right} testID="activity">
      {notifications.isPending ? (
        <RowsSkeleton />
      ) : notifications.isError && !notifications.items.length ? (
        <ErrorState title={t('activity.errorTitle')} body={errorText(notifications.error)} onRetry={() => void notifications.refetch()} />
      ) : (
        <RefreshList
          data={rows}
          keyExtractor={(row) => (row.type === 'notification' ? row.item.id : row.type === 'invitation' ? row.invitation.id : row.type === 'header' ? `h-${row.key}` : row.type)}
          itemLayoutAnimation={LinearTransition.springify().damping(22)}
          onRefresh={() => Promise.all([notifications.refetch(), invitations.refetch(), requests.refetch(), unreadChats.refetch()])}
          onEndReached={notifications.loadMore}
          loadingMore={notifications.isFetchingNextPage}
          contentContainerStyle={{ paddingBottom: space[9] + tabBarSpace }}
          renderItem={({ item: row, index }) => {
            switch (row.type) {
              case 'requests': {
                const list = requests.data ?? [];
                return (
                  <PressableScale testID="activity-requests" kind="card" onPress={() => go(paths.people('', 'requests'))} accessibilityLabel={tp('social.profile.followRequests', list.length)} style={[styles.requests, { backgroundColor: colors.violetSoft }]}>
                    <AvatarStack users={list} total={list.length} size={32} max={3} />
                    <View style={styles.flex}>
                      <Text variant="bodyStrong">{t('social.activity.requests')}</Text>
                      <Text variant="caption" tone="secondary">
                        {tp('social.profile.followRequests', list.length)}
                      </Text>
                    </View>
                    <Icon name="chevron-forward" size={18} />
                  </PressableScale>
                );
              }
              case 'header':
                return (
                  <Text variant="label" tone="secondary" style={styles.header} accessibilityRole="header">
                    {row.title}
                  </Text>
                );
              case 'invitation':
                return (
                  <Animated.View exiting={FadeOut.duration(180)} style={styles.card}>
                    <Entrance index={index}>
                      <InvitationCard
                        invitation={row.invitation}
                        busy={answer.isPending && answer.variables.invitation.id === row.invitation.id}
                        onOpen={() => openInvitation(row.invitation)}
                        onAnswer={(accept) => answer.mutate({ invitation: row.invitation, accept })}
                      />
                    </Entrance>
                  </Animated.View>
                );
              case 'notification':
                return (
                  <Entrance index={index}>
                    <NotificationRow item={row.item} onPress={open} />
                  </Entrance>
                );
              case 'empty':
                return <EmptyState illustration="no-activity" title={t('activity.emptyTitle')} body={t('activity.emptyBody')} />;
            }
          }}
        />
      )}
      {confetti}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerRight: { flexDirection: 'row' },
  header: { paddingHorizontal: space[4], paddingTop: space[4], paddingBottom: space[2] },
  requests: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, marginHorizontal: space[4], marginTop: space[2], padding: space[3], minHeight: 64 },
  card: { paddingHorizontal: space[4], paddingBottom: space[3] },
});
