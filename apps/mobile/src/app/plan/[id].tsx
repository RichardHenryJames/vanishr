import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { radius, space, type PlanDetail, type PlanOption, type PlanOptionInput, type PlanStatus, type UserSummary } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { track } from '@/analytics/track';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { prefs } from '@/state/prefs';
import { PressableScale } from '@/motion/PressableScale';
import { PullToRefresh } from '@/motion/PullToRefresh';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Avatar } from '@/ui/Avatar';
import { Sheet } from '@/ui/Sheet';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { UserRow } from '@/cards/cards';
import { eventWhen, deviceTimeZone } from '@/util/dates';
import { haptics } from '@/util/haptics';
import { planShareFacts, shareUrl as openShareSheet } from '@/util/share';
import { useCity } from '@/api/meta';
import { cityName } from '@/state/cities';
import { keys } from '@/features/social/kit/keys';
import { errorText, failToast } from '@/features/social/kit/errors';
import { go, goBack, paths } from '@/features/social/kit/nav';
import { useActivePoll, useNow } from '@/features/social/kit/data';
import { timeUntil } from '@/features/social/kit/time';
import { ActionSheet, useConfirm, type SheetAction } from '@/features/social/kit/actions';
import { StickyFooter } from '@/features/social/kit/form';
import { DetailSkeleton, LoadError, SignedOut } from '@/features/social/kit/states';
import { useConfetti } from '@/features/social/kit/Confetti';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { blockUser } from '@/features/social/kit/block';
import { EventPicker, PeoplePicker, VenuePicker } from '@/features/social/kit/pickers';
import { openChat } from '@/features/social/chat/openChat';
import { OptionThumb, useOptionSubtitle, VoteOption } from '@/features/social/plans/VoteOption';
import { applyVotes, leaders } from '@/features/social/plans/votes';

const STATUS_ICONS: Record<PlanStatus, IconName> = { voting: 'stats-chart', finalized: 'checkmark-done', cancelled: 'close-circle', completed: 'flag' };

function StatusChip({ status }: { status: PlanStatus }) {
  const { colors } = useTheme();
  const { t } = useT();
  const look = {
    voting: { bg: colors.violetSoft, fg: colors.text },
    finalized: { bg: colors.accent, fg: colors.textOnAccent },
    cancelled: { bg: colors.dangerSoft, fg: colors.danger },
    completed: { bg: colors.surfaceSunken, fg: colors.textSecondary },
  }[status];
  return (
    <Animated.View layout={LinearTransition.springify()} style={[styles.status, { backgroundColor: look.bg }]} accessibilityLiveRegion="polite">
      <Animated.View key={status} entering={ZoomIn.springify().damping(12)} style={styles.statusInner}>
        <Icon name={STATUS_ICONS[status]} size={14} color={look.fg} />
        <Text variant="meta" style={{ color: look.fg }}>
          {t(`plans.status_${status}`)}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

export default function PlanScreen() {
  const { id, created, joined } = useLocalSearchParams<{ id: string; created?: string; joined?: string }>();
  const signedIn = useSession().status === 'signedIn';
  if (!signedIn) {
    return (
      <Screen back>
        <SignedOut />
      </Screen>
    );
  }
  return <PlanView key={id} id={id} justCreated={created === '1'} justJoined={joined === '1'} />;
}

function PlanView({ id, justCreated, justJoined }: { id: string; justCreated: boolean; justJoined: boolean }) {
  const client = useQueryClient();
  const poll = useActivePoll(6000);
  const voteKey = ['planVote', id];
  const plan = useQuery({
    queryKey: keys.plan(id),
    queryFn: () => api.plans.get(id),
    refetchInterval: () => (client.isMutating({ mutationKey: voteKey }) ? false : poll),
  });
  const [pulling, setPulling] = useState(false);
  const { t } = useT();

  if (!plan.data) {
    return (
      <Screen back>
        {plan.isError ? <LoadError error={plan.error} onRetry={() => void plan.refetch()} /> : <DetailSkeleton />}
      </Screen>
    );
  }
  return (
    <Loaded
      plan={plan.data}
      justCreated={justCreated}
      justJoined={justJoined}
      pulling={pulling}
      onRefresh={() => {
        setPulling(true);
        void plan.refetch().finally(() => setPulling(false));
      }}
      refreshLabel={t('social.common.refresh')}
    />
  );
}

function Loaded({ plan, justCreated, justJoined, pulling, onRefresh, refreshLabel }: { plan: PlanDetail; justCreated: boolean; justJoined: boolean; pulling: boolean; onRefresh: () => void; refreshLabel: string }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const client = useQueryClient();
  const me = useSession().user;
  const subtitleOf = useOptionSubtitle();
  const now = useNow();
  const { celebrate, confetti } = useConfetti();
  const { ask, dialog } = useConfirm();
  const [menu, setMenu] = useState(false);
  const [invite, setInvite] = useState(justCreated);
  const [people, setPeople] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [venuePicker, setVenuePicker] = useState(false);
  const [eventPicker, setEventPicker] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [allMembers, setAllMembers] = useState(false);
  const [idea, setIdea] = useState(false);

  const id = plan.id;
  const city = useCity(plan.city?.slug ?? null);
  const voteKey = ['planVote', id];
  const joined = plan.me?.status === 'joined';
  const invited = plan.me?.status === 'invited';
  const host = joined && plan.me?.role === 'host';
  const voting = plan.status === 'voting';
  const open = voting || plan.status === 'finalized';
  const closed = plan.votingClosesAt !== null && new Date(plan.votingClosesAt).getTime() <= now;
  const canVote = joined && voting && !closed;
  const lead = leaders(plan);
  const chosen = plan.options.find((o) => o.id === plan.chosenOptionId) ?? null;
  const timezone = plan.timeZone ?? deviceTimeZone();
  const when = plan.startsAt ? eventWhen(plan.startsAt, timezone, lang) : plan.timeLabel;
  const joinedMembers = plan.members.filter((m) => m.status === 'joined');
  const canInvite = joined && open && (plan.joinPolicy === 'link' || host);
  // The host may remove any option while voting; whoever added one may only until the deadline.
  const canRemove = (option: PlanOption) => voting && (host || (joined && !closed && option.createdBy != null && option.createdBy === me?.id));

  const set = (next: PlanDetail) => client.setQueryData(keys.plan(id), next);
  const settle = (next: PlanDetail) => {
    set(next);
    void client.invalidateQueries({ queryKey: keys.myPlans });
  };

  useEffect(() => {
    if (justCreated || justJoined) celebrate();
  }, [justCreated, justJoined, celebrate]);

  useEffect(() => {
    if (justCreated) showToast({ message: tNow('social.plan.created'), icon: 'sparkles' });
  }, [justCreated]);

  // The first time a member sees the decision, celebrate it once.
  useEffect(() => {
    const seenKey = `plan-final-${id}`;
    if (plan.status !== 'finalized' || !joined || prefs.get().seen[seenKey]) return;
    prefs.markSeen(seenKey);
    celebrate();
  }, [plan.status, joined, id, celebrate]);

  const vote = useMutation({
    mutationKey: voteKey,
    scope: { id: `planVote-${id}` },
    mutationFn: (ids: string[]) => api.plans.vote(id, ids),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey: keys.plan(id) });
      const previous = client.getQueryData<PlanDetail>(keys.plan(id));
      if (previous && me) set(applyVotes(previous, ids, me));
      return { previous };
    },
    onSuccess: (data) => {
      if (client.isMutating({ mutationKey: voteKey }) <= 1) set(data);
      track('plan_voted', { entityType: 'plan', entityId: id });
    },
    onError: (error, ids, context) => {
      if (context?.previous) set(context.previous);
      failToast(error, () => vote.mutate(ids));
    },
  });

  const toggleVote = (optionId: string) => {
    const current = client.getQueryData<PlanDetail>(keys.plan(id)) ?? plan;
    const mine = current.options.filter((o) => o.votedByMe).map((o) => o.id);
    vote.mutate(mine.includes(optionId) ? mine.filter((x) => x !== optionId) : [...mine, optionId]);
  };

  const addOption = useMutation({
    mutationFn: (option: PlanOptionInput) => api.plans.addOption(id, option),
    onSuccess: (data) => {
      settle(data);
      haptics.success();
      showToast({ message: tNow('social.plan.optionAdded'), icon: 'checkmark-circle' });
    },
    onError: (error, option) => failToast(error, () => addOption.mutate(option), errorText(error)),
  });

  const removeOption = useMutation({
    mutationFn: (optionId: string) => api.plans.removeOption(id, optionId),
    onMutate: (optionId) => {
      const previous = client.getQueryData<PlanDetail>(keys.plan(id));
      if (previous) set({ ...previous, options: previous.options.filter((o) => o.id !== optionId) });
      return { previous };
    },
    onSuccess: settle,
    onError: (error, optionId, context) => {
      if (context?.previous) set(context.previous);
      failToast(error, () => removeOption.mutate(optionId));
    },
  });

  const finalize = useMutation({
    mutationFn: (optionId: string) => api.plans.finalize(id, optionId),
    onSuccess: (data) => {
      setFinalizing(false);
      prefs.markSeen(`plan-final-${id}`);
      settle(data);
      celebrate();
    },
    onError: (error, optionId) => failToast(error, () => finalize.mutate(optionId)),
  });

  const change = useMutation({
    mutationFn: (action: 'cancel' | 'complete') => (action === 'cancel' ? api.plans.cancel(id) : api.plans.complete(id)),
    onSuccess: (data) => {
      haptics.success();
      settle(data);
    },
    onError: (error, action) => failToast(error, () => change.mutate(action)),
  });

  const leave = useMutation({
    mutationFn: () => api.plans.leave(id),
    onSuccess: () => {
      haptics.toggle();
      client.removeQueries({ queryKey: keys.plan(id) });
      void client.invalidateQueries({ queryKey: keys.myPlans });
      goBack('/plans');
    },
    onError: (error) => failToast(error, () => leave.mutate()),
  });

  const invitation = useQuery({
    queryKey: ['invitations', 'plan', id],
    queryFn: async () => (await api.me.invitations()).items.find((i) => i.plan?.id === id && i.status === 'pending') ?? null,
    enabled: invited,
  });
  const answer = useMutation({
    mutationFn: ({ invitationId, accept }: { invitationId: string; accept: boolean }) => (accept ? api.invitations.accept(invitationId) : api.invitations.decline(invitationId)),
    onSuccess: (_d, { accept }) => {
      void client.invalidateQueries({ queryKey: keys.myPlans });
      void client.invalidateQueries({ queryKey: keys.invitations });
      if (accept) {
        track('plan_joined', { entityType: 'plan', entityId: id });
        celebrate();
        void client.invalidateQueries({ queryKey: keys.plan(id) });
      } else {
        showToast({ message: tNow('social.plan.declined'), icon: 'close-circle' });
        goBack('/plans');
      }
    },
    onError: (error, variables) => failToast(error, () => answer.mutate(variables)),
  });

  const sendInvites = async (ids: string[]) => {
    try {
      const { invited } = await api.plans.invite(id, ids);
      setPeople(false);
      haptics.success();
      track('invite_sent', { entityType: 'plan', entityId: id });
      showToast({ message: invited > 0 ? tp('social.plan.invitesSent', invited) : t('social.plan.nobodyInvited'), icon: 'paper-plane' });
      void client.invalidateQueries({ queryKey: keys.plan(id) });
    } catch (error) {
      failToast(error);
    }
  };

  const shareUrl = plan.joinPolicy === 'link' ? plan.shareUrl : null;
  const share = () => {
    if (!shareUrl) return;
    track('invite_sent', { entityType: 'plan', entityId: id, props: { channel: 'share' } });
    void openShareSheet(t('social.plan.shareMessage', { title: plan.title }), shareUrl, planShareFacts(plan, lang, city ? cityName(city, lang) : plan.city?.name));
  };
  const copy = (url = shareUrl) => {
    if (!url) return;
    void Clipboard.setStringAsync(url).then(() => {
      haptics.success();
      showToast({ message: tNow('social.common.linkCopied'), icon: 'copy' });
    });
  };

  const resetLink = useMutation({
    mutationFn: () => api.plans.rotateShareToken(id),
    onSuccess: (data) => {
      haptics.success();
      set(data);
      showToast({ message: tNow('social.plan.linkReset'), icon: 'link', actionLabel: tNow('social.common.copyLink'), onAction: () => copy(data.shareUrl) });
    },
    onError: (error) => failToast(error, () => resetLink.mutate()),
  });

  const inviteActions: SheetAction[] = [
    ...(shareUrl
      ? [
          { key: 'share', label: t('social.common.shareLink'), icon: 'share-social' as const, onPress: share },
          { key: 'copy', label: t('social.common.copyLink'), icon: 'copy-outline' as const, onPress: () => copy() },
        ]
      : []),
    ...(canInvite ? [{ key: 'people', label: t('social.plan.pickPeople'), icon: 'person-add' as const, onPress: () => setPeople(true) }] : []),
  ];

  const onLeave = () => {
    if (host && joinedMembers.length > 1) {
      haptics.warning();
      showToast({ message: t('social.plan.hostCantLeave'), icon: 'information-circle' });
      return;
    }
    ask({ title: t('social.plan.leaveTitle'), body: t('social.plan.leaveBody'), confirmLabel: t('social.plan.leave'), destructive: true, onConfirm: () => leave.mutate() });
  };

  const menuActions: SheetAction[] = [
    ...(canInvite || shareUrl ? [{ key: 'invite', label: t('social.plan.invite'), icon: 'person-add-outline' as const, onPress: () => setInvite(true) }] : []),
    ...(host && voting ? [{ key: 'edit', label: t('social.plan.edit'), icon: 'create-outline' as const, onPress: () => go(`/create/plan?editId=${id}`) }] : []),
    ...(host && open && shareUrl
      ? [
          {
            key: 'reset-link',
            label: t('social.plan.resetLink'),
            icon: 'refresh' as const,
            onPress: () => ask({ title: t('social.plan.resetLinkTitle'), body: t('social.plan.resetLinkBody'), confirmLabel: t('social.plan.resetLink'), onConfirm: () => resetLink.mutate() }),
          },
        ]
      : []),
    ...(host && plan.status === 'finalized' && (!plan.startsAt || new Date(plan.startsAt).getTime() <= now)
      ? [{ key: 'complete', label: t('social.plan.complete'), icon: 'flag-outline' as const, onPress: () => change.mutate('complete') }]
      : []),
    ...(joined ? [{ key: 'leave', label: t('social.plan.leave'), icon: 'exit-outline' as const, onPress: onLeave }] : []),
    ...(host && open
      ? [
          {
            key: 'cancel',
            label: t('social.plan.cancel'),
            icon: 'close-circle-outline' as const,
            destructive: true,
            onPress: () =>
              ask({ title: t('social.plan.cancelTitle'), body: t('social.plan.cancelBody'), confirmLabel: t('social.plan.cancel'), cancelLabel: t('social.plan.keep'), destructive: true, onConfirm: () => change.mutate('cancel') }),
          },
        ]
      : []),
    ...(!host
      ? [
          {
            key: 'report',
            label: t('social.plan.report'),
            icon: 'flag-outline' as const,
            destructive: true,
            onPress: () => setReport({ type: 'plan', id, blockUser: { id: plan.host.id, name: plan.host.displayName } }),
          },
        ]
      : []),
  ];

  const openOption = (option: PlanOption) => {
    if (option.event) go(paths.event(option.event.citySlug, option.event.slug));
    else if (option.venue) go(paths.venue(option.venue.citySlug, option.venue.slug));
  };
  const openUser = (user: UserSummary) => go(paths.user(user.username));
  const sortedOptions = [...plan.options].sort((a, b) => b.votes - a.votes);
  const members = allMembers ? plan.members : plan.members.slice(0, 6);

  const right = (
    <View style={styles.headerActions}>
      {joined ? <IconButton icon="chatbubbles-outline" label={t('social.plan.chat')} testID="plan-chat" onPress={() => openChat({ kind: 'plan', id })} /> : null}
      {menuActions.length ? <IconButton icon="ellipsis-horizontal" label={t('social.common.more')} testID="plan-more" onPress={() => setMenu(true)} /> : null}
    </View>
  );

  return (
    <Screen back right={right} testID="plan-detail">
      <PullToRefresh refreshing={pulling} onRefresh={onRefresh} label={refreshLabel}>
        {(onScroll) => (
          <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} overScrollMode="never" contentContainerStyle={styles.body}>
            <View style={styles.heading}>
              <StatusChip status={plan.status} />
              <Text variant="headline" accessibilityRole="header">
                {plan.title}
              </Text>
              {when ? (
                <View style={styles.line}>
                  <Icon name="time-outline" size={16} color={colors.violet} />
                  <Text variant="meta" tone="violet" style={styles.flex}>
                    {when}
                  </Text>
                </View>
              ) : null}
              <PressableScale onPress={() => openUser(plan.host)} accessibilityLabel={t('plans.hostedBy', { name: plan.host.displayName })} style={styles.line}>
                <Avatar user={plan.host} size={28} />
                <Text variant="secondary" tone="secondary" style={styles.flex}>
                  {t('plans.hostedBy', { name: plan.host.displayName })} · {t('social.plan.spots', { count: plan.memberCount, max: plan.maxMembers })}
                </Text>
              </PressableScale>
              {plan.description ? <Text variant="body">{plan.description}</Text> : null}
            </View>

            {invited ? (
              <Animated.View entering={FadeInDown.springify()} style={[styles.banner, { backgroundColor: colors.violetSoft }]}>
                <Text variant="bodyStrong">{t('social.plan.invitedBy', { name: invitation.data?.inviter.displayName ?? plan.host.displayName })}</Text>
                {invitation.data?.message ? <Text variant="secondary">“{invitation.data.message}”</Text> : null}
                <View style={styles.row}>
                  <Button
                    testID="plan-accept"
                    style={styles.flex}
                    size="md"
                    label={t('social.plan.acceptInvite')}
                    disabled={!invitation.data}
                    loading={answer.isPending && answer.variables.accept}
                    onPress={() => invitation.data && answer.mutate({ invitationId: invitation.data.id, accept: true })}
                  />
                  <Button
                    style={styles.flex}
                    size="md"
                    variant="secondary"
                    label={t('social.plan.declineInvite')}
                    disabled={!invitation.data}
                    onPress={() => invitation.data && answer.mutate({ invitationId: invitation.data.id, accept: false })}
                  />
                </View>
              </Animated.View>
            ) : null}

            {plan.status === 'finalized' && chosen ? (
              <Animated.View entering={ZoomIn.springify().damping(14)}>
                <PressableScale kind="card" onPress={() => openOption(chosen)} disabled={!chosen.event && !chosen.venue} accessibilityLabel={`${t('social.plan.decided')} ${chosen.title}`} style={[styles.winner, { backgroundColor: colors.accent }]}>
                  <Text variant="label" tone="onAccent">
                    {t('social.plan.decided')}
                  </Text>
                  <View style={styles.winnerRow}>
                    <OptionThumb option={chosen} size={72} />
                    <View style={styles.flex}>
                      <Text variant="section" tone="onAccent" numberOfLines={3}>
                        {chosen.title}
                      </Text>
                      <Text variant="meta" tone="onAccent" numberOfLines={2}>
                        {subtitleOf(chosen) || when || ''}
                      </Text>
                    </View>
                  </View>
                </PressableScale>
              </Animated.View>
            ) : null}

            {plan.status === 'cancelled' || plan.status === 'completed' ? (
              <View style={[styles.banner, { backgroundColor: plan.status === 'cancelled' ? colors.dangerSoft : colors.surfaceSunken }]}>
                <Text variant="bodyStrong">{plan.status === 'cancelled' ? t('social.plan.cancelled') : t('social.plan.completed')}</Text>
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text variant="section" accessibilityRole="header" style={styles.flex}>
                  {t('plans.options')}
                </Text>
                {voting && plan.votingClosesAt ? (
                  <Text variant="caption" tone={closed ? 'warning' : 'secondary'}>
                    {closed ? '' : t('social.plan.closesIn', { when: timeUntil(plan.votingClosesAt, lang, new Date(now)) ?? '' })}
                  </Text>
                ) : null}
              </View>
              {voting && joined ? (
                <Text variant="caption" tone={closed ? 'warning' : 'secondary'}>
                  {closed ? t('social.plan.closed') : t('social.plan.voteHint')}
                </Text>
              ) : null}
              {plan.options.length === 0 ? (
                <Text tone="secondary" variant="secondary" style={styles.empty}>
                  {t('social.plan.noOptions')}
                </Text>
              ) : (
                plan.options.map((option, i) => (
                  <VoteOption
                    key={option.id}
                    testID={`option-${i}`}
                    option={option}
                    voters={Math.max(1, plan.memberCount)}
                    leading={voting && lead.includes(option.id)}
                    chosen={option.id === plan.chosenOptionId}
                    canVote={canVote}
                    onToggle={() => toggleVote(option.id)}
                    onOpen={option.event || option.venue ? () => openOption(option) : undefined}
                    onRemove={
                      canRemove(option)
                        ? () => ask({ title: t('social.plan.removeTitle'), body: t('social.plan.removeBody'), confirmLabel: t('common.remove'), destructive: true, onConfirm: () => removeOption.mutate(option.id) })
                        : undefined
                    }
                  />
                ))
              )}
              {joined && voting && plan.options.length < 8 ? (
                <Button testID="plan-add-option" label={t('social.plan.addOption')} variant="secondary" icon="add" size="md" onPress={() => setAdding(true)} loading={addOption.isPending} />
              ) : null}
            </View>

            <View style={styles.section}>
              <Text variant="section" accessibilityRole="header">
                {t('social.plan.members')}
              </Text>
              <Text variant="caption" tone="secondary">
                {tp('social.plan.membersIn', joinedMembers.length || plan.memberCount)}
              </Text>
              {members.map((m) => (
                <UserRow
                  key={m.user.id}
                  user={m.user}
                  onPress={() => openUser(m.user)}
                  subtitle={m.role === 'host' ? t('social.plan.host') : m.status === 'invited' ? t('social.plan.pending') : `@${m.user.username}`}
                  trailing={m.status === 'joined' ? <Icon name="checkmark-circle" size={20} color={colors.success} /> : <Icon name="hourglass-outline" size={18} color={colors.textTertiary} />}
                />
              ))}
              {plan.members.length > members.length ? <Button label={t('common.seeAll')} variant="ghost" size="md" onPress={() => setAllMembers(true)} /> : null}
            </View>
          </Animated.ScrollView>
        )}
      </PullToRefresh>

      {joined && open ? (
        <Animated.View entering={FadeIn}>
          <StickyFooter>
            <View style={styles.row}>
              {host && voting && plan.options.length > 0 ? (
                <Button testID="plan-pick-winner" style={styles.flex} icon="trophy" label={t('social.plan.pickWinner')} onPress={() => setFinalizing(true)} />
              ) : (
                <Button testID="plan-open-chat" style={styles.flex} icon="chatbubbles" label={t('social.plan.chat')} variant={plan.status === 'finalized' ? 'primary' : 'secondary'} onPress={() => openChat({ kind: 'plan', id })} />
              )}
              {canInvite || shareUrl ? <Button testID="plan-invite" style={styles.flex} icon="person-add" label={t('social.plan.invite')} variant={host && voting && plan.options.length > 0 ? 'secondary' : plan.status === 'finalized' ? 'secondary' : 'primary'} onPress={() => setInvite(true)} /> : null}
            </View>
          </StickyFooter>
        </Animated.View>
      ) : null}

      <ActionSheet visible={menu} onClose={() => setMenu(false)} title={plan.title} actions={menuActions} />
      <ActionSheet visible={invite && inviteActions.length > 0} onClose={() => setInvite(false)} title={t('social.plan.inviteTitle')} actions={inviteActions} />
      <ActionSheet
        visible={adding}
        onClose={() => setAdding(false)}
        title={t('social.plan.addOption')}
        actions={[
          { key: 'place', label: t('social.plan.addPlace'), icon: 'location-outline', onPress: () => setVenuePicker(true) },
          { key: 'event', label: t('social.plan.addEvent'), icon: 'calendar-outline', onPress: () => setEventPicker(true) },
          { key: 'idea', label: t('social.plan.addIdea'), icon: 'bulb-outline', onPress: () => setIdea(true) },
        ]}
      />
      <IdeaSheet visible={idea} onClose={() => setIdea(false)} onAdd={(title) => addOption.mutate({ title })} />
      <VenuePicker visible={venuePicker} onClose={() => setVenuePicker(false)} onPick={(v) => addOption.mutate({ title: v.name.slice(0, 100), venueId: v.id })} />
      <EventPicker visible={eventPicker} onClose={() => setEventPicker(false)} onPick={(e) => addOption.mutate({ title: e.title.slice(0, 100), eventId: e.id })} />
      <PeoplePicker
        visible={people}
        onClose={() => setPeople(false)}
        title={t('social.plan.inviteTitle')}
        exclude={plan.members.map((m) => m.user.id)}
        onSubmit={sendInvites}
      />
      <Sheet visible={finalizing} onClose={() => setFinalizing(false)} title={t('social.plan.winnerTitle')}>
        <FinalizeList options={sortedOptions} busy={finalize.isPending} onConfirm={(optionId) => finalize.mutate(optionId)} />
      </Sheet>
      <ReportSheet target={report} onClose={() => setReport(null)} onBlock={(user) => void blockUser(user).then((ok) => ok && goBack('/plans'))} />
      {dialog}
      {confetti}
    </Screen>
  );
}

function FinalizeList({ options, busy, onConfirm }: { options: PlanOption[]; busy: boolean; onConfirm: (optionId: string) => void }) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const [picked, setPicked] = useState(options[0]?.id ?? null);
  return (
    <View style={styles.finalize}>
      <View accessibilityRole="radiogroup" style={styles.finalizeList}>
        {options.map((o) => {
          const selected = o.id === picked;
          return (
            <PressableScale
              key={o.id}
              haptic="selection"
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${o.title}, ${tp('social.plan.votes', o.votes)}`}
              onPress={() => setPicked(o.id)}
              style={[styles.finalizeRow, { backgroundColor: selected ? colors.accentSoft : colors.surface, borderColor: selected ? colors.accent : colors.border }]}>
              <Icon name={selected ? 'radio-button-on' : 'radio-button-off'} color={selected ? colors.violet : colors.textTertiary} />
              <Text variant="bodyStrong" style={styles.flex} numberOfLines={2}>
                {o.title}
              </Text>
              <Text variant="meta" tone="secondary">
                {tp('social.plan.votes', o.votes)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
      <Button testID="plan-lock-in" label={t('social.plan.lockIn')} icon="checkmark-done" loading={busy} disabled={!picked} onPress={() => picked && onConfirm(picked)} />
    </View>
  );
}

function IdeaForm({ onAdd }: { onAdd: (title: string) => void }) {
  const { t } = useT();
  const [text, setText] = useState('');
  const submit = () => {
    if (text.trim().length >= 2) onAdd(text.trim());
  };
  return (
    <View style={styles.finalize}>
      <TextField label={t('social.plan.ideaTitle')} placeholder={t('social.plan.ideaPlaceholder')} value={text} onChangeText={setText} maxLength={100} autoFocus onSubmitEditing={submit} returnKeyType="done" />
      <Button label={t('social.plan.ideaAdd')} disabled={text.trim().length < 2} onPress={submit} />
    </View>
  );
}

function IdeaSheet({ visible, onClose, onAdd }: { visible: boolean; onClose: () => void; onAdd: (title: string) => void }) {
  const { t } = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('social.plan.addOption')}>
      <IdeaForm
        onAdd={(title) => {
          onClose();
          onAdd(title);
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerActions: { flexDirection: 'row' },
  body: { paddingHorizontal: space[4], paddingBottom: space[9], gap: space[5] },
  status: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: 4 },
  statusInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heading: { gap: space[2] },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 28 },
  banner: { borderRadius: radius.card, padding: space[4], gap: space[2] },
  row: { flexDirection: 'row', gap: space[2] },
  winner: { borderRadius: radius.card, padding: space[4], gap: space[2] },
  winnerRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  section: { gap: space[2] },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  empty: { paddingVertical: space[3] },
  finalize: { gap: space[3], paddingBottom: space[2] },
  finalizeList: { gap: space[2] },
  finalizeRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderWidth: 1.5, borderRadius: radius.card, padding: space[3], minHeight: 56 },
});