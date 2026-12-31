import { useCallback, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeIn } from 'react-native-reanimated';
import { radius, space, type GoingPlan, type Me } from '@irl/shared';
import { api } from '@/api/client';
import { session, useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { CommunityCard, PlanCard } from '@/cards/cards';
import { PressableScale } from '@/motion/PressableScale';
import { CountTicker } from '@/motion/CountTicker';
import { Entrance } from '@/motion/Entrance';
import { PullToRefresh } from '@/motion/PullToRefresh';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Icon, type IconName } from '@/ui/Icon';
import { useTabBarSpace } from '@/features/shell/TabBar';
import { IconButton } from '@/ui/IconButton';
import { Avatar, AvatarStack } from '@/ui/Avatar';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { Skeleton } from '@/ui/Skeleton';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { shareLink } from '@/util/share';
import { keys } from '@/features/social/kit/keys';
import { forgetQuickGoing } from '@/going/useQuickGoing';
import { go, paths } from '@/features/social/kit/nav';
import { errorText, failToast } from '@/features/social/kit/errors';
import { ActionSheet, useConfirm, type SheetAction } from '@/features/social/kit/actions';
import { RowsSkeleton, SignedOut } from '@/features/social/kit/states';
import { GoingRow } from '@/features/social/profile/GoingRow';

type Tab = 'going' | 'saved' | 'plans' | 'communities';

export default function ProfileTab() {
  const { t } = useT();
  const { status, user } = useSession();
  const settings = <IconButton icon="settings-outline" testID="profile-settings" label={t('profile.settings')} onPress={() => go('/settings')} />;

  if (status !== 'signedIn') {
    return (
      <Screen title={t('profile.title')} right={settings} testID="profile">
        {status === 'loading' ? <RowsSkeleton /> : <SignedOut title={t('profile.signInTitle')} body={t('profile.signInBody')} />}
      </Screen>
    );
  }
  if (!user) {
    return (
      <Screen title={t('profile.title')} right={settings} testID="profile">
        <RetryProfile />
      </Screen>
    );
  }
  return <OwnProfile me={user} />;
}

function RetryProfile() {
  const { t } = useT();
  const load = useQuery({ queryKey: ['me', 'retry'], queryFn: () => session.refreshUser().then(() => true), retry: 1 });
  return load.isFetching ? <RowsSkeleton /> : <ErrorState title={t('profile.errorTitle')} onRetry={() => void load.refetch()} />;
}

function Count({ value, label, onPress }: { value: number; label: string; onPress?: () => void }) {
  return (
    <PressableScale onPress={onPress} disabled={!onPress} accessibilityLabel={`${value} ${label}`} style={styles.count}>
      <CountTicker count={value} variant="section" />
      <Text variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

function ToolRow({ icon, title, body, onPress, testID }: { icon: IconName; title: string; body: string; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={`${title}. ${body}`} style={[styles.tool, { backgroundColor: colors.surfaceRaised }]}>
      <View style={[styles.toolIcon, { backgroundColor: colors.violetSoft }]}>
        <Icon name={icon} size={20} />
      </View>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" tone="secondary" numberOfLines={2}>
          {body}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.textTertiary} />
    </PressableScale>
  );
}

function OwnProfile({ me }: { me: Me }) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const tabBarSpace = useTabBarSpace();
  const client = useQueryClient();
  const [tab, setTab] = useState<Tab>('going');
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const [pulling, setPulling] = useState(false);
  const [menu, setMenu] = useState(false);
  const [goingMenu, setGoingMenu] = useState<GoingPlan | null>(null);
  const { ask, dialog } = useConfirm();

  const going = useQuery({ queryKey: keys.myGoing(when), queryFn: () => api.me.going({ when }), enabled: tab === 'going' });
  const events = useQuery({ queryKey: keys.myEvents('going', when), queryFn: () => api.me.events({ status: 'going', when }), enabled: tab === 'going' });
  const saved = useQuery({ queryKey: [...keys.mySaved, 'preview'], queryFn: () => api.me.saved(), enabled: tab === 'saved' });
  const plans = useQuery({ queryKey: [...keys.myPlans, 'preview'], queryFn: () => api.me.plans(), enabled: tab === 'plans' });
  const communities = useQuery({ queryKey: keys.myCommunities, queryFn: () => api.me.communities(), enabled: tab === 'communities' });
  const requests = useQuery({ queryKey: keys.followRequests, queryFn: () => api.me.followRequests() });
  const referral = useQuery({ queryKey: keys.referral, queryFn: () => api.me.referral(), staleTime: 10 * 60_000 });

  useFocusEffect(
    useCallback(() => {
      void session.refreshUser();
    }, []),
  );

  const refresh = () => {
    setPulling(true);
    const active = [tab === 'going' ? going.refetch() : null, tab === 'going' ? events.refetch() : null, tab === 'saved' ? saved.refetch() : null, tab === 'plans' ? plans.refetch() : null, tab === 'communities' ? communities.refetch() : null, requests.refetch(), session.refreshUser()];
    void Promise.all(active).finally(() => setPulling(false));
  };

  const removeGoing = useMutation({
    mutationFn: (plan: GoingPlan) => api.venues.clearGoing(plan.venue.id, plan.entry.date),
    onMutate: (plan) => {
      const previous = client.getQueryData(keys.myGoing(when));
      client.setQueryData<{ items: GoingPlan[]; nextCursor: string | null }>(keys.myGoing(when), (d) => (d ? { ...d, items: d.items.filter((g) => !(g.venue.id === plan.venue.id && g.entry.date === plan.entry.date)) } : d));
      haptics.toggle();
      return { previous };
    },
    onSuccess: (_d, plan) => {
      forgetQuickGoing(plan.venue.id);
      void client.invalidateQueries({ queryKey: ['venueGoing', plan.venue.id] });
      void client.invalidateQueries({ queryKey: ['home'] });
      void client.invalidateQueries({ queryKey: ['hangouts'] });
      track('going_cleared', { entityType: 'venue', entityId: plan.venue.id });
      showToast({ message: t('social.going.removed'), icon: 'checkmark-circle' });
    },
    onError: (error, plan, context) => {
      client.setQueryData(keys.myGoing(when), context?.previous);
      failToast(error, () => removeGoing.mutate(plan));
    },
  });

  const inviteFriends = () => {
    const link = referral.data?.link;
    if (!link) {
      void referral.refetch();
      return;
    }
    haptics.tick();
    track('invite_sent', { props: { channel: 'referral' } });
    void Share.share({ message: `${t('social.profile.inviteMessage')}\n${link}`, url: link }).catch(() => undefined);
  };

  const menuActions: SheetAction[] = [
    { key: 'edit', label: t('social.profile.edit'), icon: 'create-outline', onPress: () => go('/profile/edit') },
    { key: 'share', label: t('social.profile.share'), icon: 'share-outline', onPress: () => void shareLink(me.displayName, `/u/${me.username}`) },
    { key: 'view', label: t('social.profile.viewPublic'), icon: 'eye-outline', onPress: () => go(paths.user(me.username)) },
    { key: 'blocked', label: t('social.profile.blockedPeople'), icon: 'ban-outline', onPress: () => go(paths.people(me.id, 'blocked')) },
    { key: 'settings', label: t('profile.settings'), icon: 'settings-outline', onPress: () => go('/settings') },
  ];

  const goingActions: SheetAction[] = goingMenu
    ? [
        { key: 'place', label: t('social.going.viewPlace'), icon: 'location-outline', onPress: () => go(paths.venue(goingMenu.venue.citySlug, goingMenu.venue.slug)) },
        ...(when === 'upcoming'
          ? [
              { key: 'plan', label: t('social.going.makePlan'), icon: 'people-outline' as const, onPress: () => go(`/create/plan?venueId=${goingMenu.venue.id}&date=${goingMenu.entry.date}`) },
              {
                key: 'remove',
                label: t('social.going.remove'),
                icon: 'close-circle-outline' as const,
                destructive: true,
                onPress: () => ask({ title: t('social.going.remove'), body: goingMenu.venue.name, confirmLabel: t('common.remove'), destructive: true, onConfirm: () => removeGoing.mutate(goingMenu) }),
              },
            ]
          : []),
      ]
    : [];

  const goingItems = going.data?.items ?? [];
  const eventItems = events.data?.items ?? [];

  return (
    <Screen
      testID="profile"
      right={
        <View style={styles.headerRight}>
          <IconButton icon="settings-outline" testID="profile-settings" label={t('profile.settings')} onPress={() => go('/settings')} />
          <IconButton icon="ellipsis-horizontal" label={t('social.common.more')} onPress={() => setMenu(true)} />
        </View>
      }
      title={`@${me.username}`}>
      <PullToRefresh refreshing={pulling} onRefresh={refresh} label={t('social.common.refresh')}>
        {(onScroll) => (
          <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} overScrollMode="never" contentContainerStyle={[styles.body, { paddingBottom: space[10] + tabBarSpace }]}>
            <Entrance>
              <View style={styles.hero}>
                <PressableScale testID="profile-avatar" onPress={() => go('/profile/edit')} accessibilityLabel={t('social.profile.edit')}>
                  <Avatar user={me} size={88} ring />
                </PressableScale>
                <View style={styles.counts}>
                  <Count value={me.counts.followers} label={t('social.profile.followersLabel')} onPress={() => go(paths.people(me.id, 'followers', me.username))} />
                  <Count value={me.counts.following} label={t('social.profile.followingLabel')} onPress={() => go(paths.people(me.id, 'following', me.username))} />
                </View>
              </View>
              <View style={styles.about}>
                <Text variant="section">{me.displayName}</Text>
                {me.profile.bio ? <Text variant="secondary">{me.profile.bio}</Text> : null}
              </View>
              <View style={styles.row}>
                <Button testID="profile-edit" size="md" variant="secondary" label={t('social.profile.edit')} onPress={() => go('/profile/edit')} style={styles.flex} />
                <Button size="md" variant="secondary" label={t('social.profile.share')} onPress={() => void shareLink(me.displayName, `/u/${me.username}`)} style={styles.flex} />
              </View>
            </Entrance>

            {requests.data && requests.data.length > 0 ? (
              <PressableScale testID="profile-requests" kind="card" onPress={() => go(paths.people(me.id, 'requests'))} accessibilityLabel={tp('social.profile.followRequests', requests.data.length)} style={[styles.tool, { backgroundColor: colors.violetSoft }]}>
                <AvatarStack users={requests.data} total={requests.data.length} size={28} max={3} />
                <Text variant="bodyStrong" style={styles.flex}>
                  {tp('social.profile.followRequests', requests.data.length)}
                </Text>
                <Icon name="chevron-forward" size={18} />
              </PressableScale>
            ) : null}

            <ToolRow testID="profile-organiser" icon="megaphone-outline" title={t('social.profile.organiserTools')} body={t('social.profile.organiserToolsBody')} onPress={() => go('/organizer')} />
            <ToolRow
              icon="gift-outline"
              title={t('social.profile.inviteFriends')}
              body={referral.data && referral.data.signups > 0 ? tp('social.profile.inviteJoined', referral.data.signups) : t('social.profile.inviteBody')}
              onPress={inviteFriends}
            />

            <SegmentedControl<Tab>
              value={tab}
              onChange={setTab}
              segments={[
                { value: 'going', label: t('social.profile.tabGoing') },
                { value: 'saved', label: t('social.profile.tabSaved') },
                { value: 'plans', label: t('social.profile.tabPlans') },
                { value: 'communities', label: t('social.profile.tabCommunities') },
              ]}
            />

            <Animated.View key={tab} entering={FadeIn.duration(220)} style={styles.list}>
              {tab === 'going' ? (
                <>
                  <View style={styles.chips}>
                    <Chip label={t('social.profile.upcomingGoing')} selected={when === 'upcoming'} onPress={() => setWhen('upcoming')} />
                    <Chip label={t('social.profile.pastGoing')} selected={when === 'past'} onPress={() => setWhen('past')} />
                  </View>
                  {going.isPending || events.isPending ? (
                    <Skeleton height={88} radius={radius.card} />
                  ) : going.isError && events.isError ? (
                    <ErrorState title={t('profile.errorTitle')} body={errorText(going.error)} onRetry={refresh} />
                  ) : !goingItems.length && !eventItems.length ? (
                    <EmptyState compact illustration="nobody-going" title={t('social.profile.goingEmptyTitle')} body={t('social.profile.goingEmptyBody')} actionLabel={t('social.profile.sayGoing')} onAction={() => go('/create/going')} />
                  ) : (
                    <>
                      {goingItems.length ? <Text variant="subsection">{t('social.profile.places')}</Text> : null}
                      {goingItems.map((g, i) => (
                        <Entrance key={`${g.venue.id}-${g.entry.date}`} index={i}>
                          <GoingRow plan={g} onMenu={setGoingMenu} />
                        </Entrance>
                      ))}
                      {eventItems.length ? <Text variant="subsection">{t('social.profile.events')}</Text> : null}
                      {eventItems.map((e) => (
                        <EventCard key={e.id} event={e} variant="compact" onPress={() => go(paths.event(e.citySlug, e.slug))} />
                      ))}
                    </>
                  )}
                </>
              ) : tab === 'saved' ? (
                saved.isPending ? (
                  <Skeleton height={92} radius={radius.card} />
                ) : saved.isError ? (
                  <ErrorState title={t('profile.errorTitle')} body={errorText(saved.error)} onRetry={() => void saved.refetch()} />
                ) : !saved.data.items.length ? (
                  <EmptyState compact illustration="no-events" title={t('social.profile.savedEmptyTitle')} body={t('social.profile.savedEmptyBody')} actionLabel={t('social.profile.explore')} onAction={() => go('/explore')} />
                ) : (
                  <>
                    {saved.data.items.slice(0, 5).map((e) => (
                      <EventCard key={e.id} event={e} variant="compact" onPress={() => go(paths.event(e.citySlug, e.slug))} />
                    ))}
                    <Button testID="profile-all-saved" label={t('social.profile.seeSaved')} variant="ghost" size="md" onPress={() => go('/profile/saved')} />
                  </>
                )
              ) : tab === 'plans' ? (
                plans.isPending ? (
                  <Skeleton height={120} radius={radius.card} />
                ) : plans.isError ? (
                  <ErrorState title={t('profile.errorTitle')} body={errorText(plans.error)} onRetry={() => void plans.refetch()} />
                ) : !plans.data.items.length ? (
                  <EmptyState compact illustration="no-plans" title={t('social.plan.emptyTitle')} body={t('social.plan.emptyBody')} actionLabel={t('social.plan.new')} onAction={() => go('/create/plan')} />
                ) : (
                  <>
                    {plans.data.items.slice(0, 5).map((p) => (
                      <PlanCard key={p.id} plan={p} onPress={() => go(paths.plan(p.id))} />
                    ))}
                    <Button label={t('social.profile.allPlans')} variant="ghost" size="md" onPress={() => go('/plans')} />
                  </>
                )
              ) : communities.isPending ? (
                <Skeleton height={150} radius={radius.card} />
              ) : communities.isError ? (
                <ErrorState title={t('profile.errorTitle')} body={errorText(communities.error)} onRetry={() => void communities.refetch()} />
              ) : !communities.data.length ? (
                <EmptyState compact illustration="no-communities" title={t('social.profile.communitiesEmptyTitle')} body={t('social.profile.communitiesEmptyBody')} actionLabel={t('social.profile.browseCommunities')} onAction={() => go('/communities')} />
              ) : (
                <>
                  {communities.data.map((c) => (
                    <CommunityCard key={c.id} community={c} onPress={() => go(paths.community(c.citySlug, c.slug))} />
                  ))}
                  <Button label={t('social.profile.browseCommunities')} variant="ghost" size="md" onPress={() => go('/communities')} />
                </>
              )}
            </Animated.View>
          </Animated.ScrollView>
        )}
      </PullToRefresh>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={menuActions} />
      <ActionSheet visible={goingMenu !== null} onClose={() => setGoingMenu(null)} title={goingMenu?.venue.name} actions={goingActions} />
      {dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerRight: { flexDirection: 'row' },
  body: { paddingHorizontal: space[4], paddingBottom: space[10], gap: space[3] },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  counts: { flex: 1, flexDirection: 'row', justifyContent: 'space-evenly' },
  count: { alignItems: 'center', minWidth: 72, minHeight: 48, justifyContent: 'center' },
  about: { paddingVertical: space[3], gap: space[1] },
  row: { flexDirection: 'row', gap: space[2] },
  tool: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[3], minHeight: 64 },
  toolIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: space[2] },
  list: { gap: space[3] },
});
