import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type FlatList } from 'react-native';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import Animated, { FadeInDown, LinearTransition, useAnimatedReaction, useAnimatedRef, useScrollOffset } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { radius, space, type CommunityDetail, type CommunityMember, type CommunityPost, type EventCard as Event, type Page, type UserSummary } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta, useShownImage } from '@/api/meta';
import { useSession } from '@/auth/session';
import { requireSignIn } from '@/auth/gate';
import { track } from '@/analytics/track';
import { maybeAskForPush } from '@/push/push';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { UserRow } from '@/cards/cards';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { sharedCover } from '@/motion/shared';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Img } from '@/ui/Img';
import { CreditButton } from '@/ui/Credit';
import { PlaceArt } from '@/ui/PlaceArt';
import { Badge } from '@/ui/Badge';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Avatar, AvatarStack } from '@/ui/Avatar';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Sheet } from '@/ui/Sheet';
import { centred, maxWidths } from '@/ui/layout';
import { EmptyState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { shareLink } from '@/util/share';
import { keys } from '@/features/social/kit/keys';
import { errorText, failToast, isStatus } from '@/features/social/kit/errors';
import { go, goBack, paths } from '@/features/social/kit/nav';
import { createSubmissionKeys, useInfinitePage } from '@/features/social/kit/data';
import { fullDate } from '@/features/social/kit/time';
import { ActionSheet, useConfirm, type SheetAction } from '@/features/social/kit/actions';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { DetailSkeleton, LoadError, RowsSkeleton } from '@/features/social/kit/states';
import { useConfetti } from '@/features/social/kit/Confetti';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { blockUser } from '@/features/social/kit/block';
import { EventPicker, PeoplePicker } from '@/features/social/kit/pickers';
import { openChat } from '@/features/social/chat/openChat';
import { PostCard } from '@/features/social/communities/PostCard';
import { Composer, type PostDraft } from '@/features/social/communities/Composer';

type Tab = 'posts' | 'events' | 'about' | 'members';
type MemberChange = {
  user: UserSummary;
  change: { role?: 'owner' | 'moderator' | 'member'; status?: 'active' | 'banned' | 'removed' };
  wasPending?: boolean;
};
type Row =
  | { type: 'composer' }
  | { type: 'post'; post: CommunityPost; pending?: boolean }
  | { type: 'event'; event: Event }
  | { type: 'member'; member: CommunityMember }
  | { type: 'about' }
  | { type: 'gate' }
  | { type: 'empty'; tab: Tab }
  | { type: 'loading' };

export default function CommunityScreen() {
  const { city, slug } = useLocalSearchParams<{ city: string; slug: string }>();
  const community = useQuery({ queryKey: keys.community(city, slug), queryFn: () => api.communities.bySlug(city, slug) });
  if (!community.data) {
    return (
      <Screen back>
        {community.isError ? <LoadError error={community.error} onRetry={() => void community.refetch()} /> : <DetailSkeleton />}
      </Screen>
    );
  }
  return <CommunityView key={community.data.id} community={community.data} refetch={community.refetch} />;
}

function CommunityView({ community: c, refetch }: { community: CommunityDetail; refetch: () => Promise<unknown> }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const meta = useMeta();
  const shown = useShownImage();
  const cover = shown(c.cover);
  const session = useSession();
  const me = session.user;
  const [tab, setTab] = useState<Tab>('posts');
  const [menu, setMenu] = useState(false);
  const [compose, setCompose] = useState(false);
  const [sending, setSending] = useState<CommunityPost[]>([]);
  const [postMenu, setPostMenu] = useState<CommunityPost | null>(null);
  const [memberMenu, setMemberMenu] = useState<CommunityMember | null>(null);
  const [requests, setRequests] = useState(false);
  const [eventPicker, setEventPicker] = useState(false);
  const [invite, setInvite] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [postKeys] = useState(createSubmissionKeys);
  const { ask, dialog } = useConfirm();
  const { celebrate, confetti } = useConfetti();

  const signedIn = session.status === 'signedIn';
  const status = c.me?.status;
  const isMember = status === 'active';
  const isOwner = isMember && c.me?.role === 'owner';
  const moderator = c.canModerate;
  const cityId = meta.data?.cities.find((x) => x.slug === c.citySlug)?.id ?? null;
  const detailKey = keys.community(c.citySlug, c.slug);

  // Light status icons while the dark cover is behind them; the theme's own style once it has scrolled away.
  const listRef = useAnimatedRef<FlatList<Row>>();
  const offset = useScrollOffset(listRef);
  const coverBottom = (useWindowDimensions().width * 10) / 16 - insets.top;
  const focused = useIsFocused();
  const [overCover, setOverCover] = useState(true);
  useAnimatedReaction(
    () => offset.value < coverBottom,
    (next, previous) => {
      if (next !== previous) scheduleOnRN(setOverCover, next);
    },
  );

  const posts = useInfinitePage(keys.communityPosts(c.id), (cursor) => api.communities.posts(c.id, cursor), { enabled: isMember || (signedIn && moderator) });
  const events = useInfinitePage(keys.communityEvents(c.id), (cursor) => api.communities.events(c.id, cursor), { enabled: tab === 'events' });
  const members = useInfinitePage(keys.communityMembers(c.id, 'active'), (cursor) => api.communities.members(c.id, { cursor }), { enabled: tab === 'members' && (isMember || moderator) });
  const pending = useQuery({ queryKey: keys.communityMembers(c.id, 'pending'), queryFn: () => api.communities.members(c.id, { status: 'pending' }), enabled: moderator });

  const setDetail = (patch: (current: CommunityDetail) => CommunityDetail) => {
    const current = client.getQueryData<CommunityDetail>(detailKey);
    if (current) client.setQueryData(detailKey, patch(current));
  };
  const refreshLists = () => {
    void client.invalidateQueries({ queryKey: keys.myCommunities });
    void client.invalidateQueries({ queryKey: ['communities'] });
  };

  const membership = useMutation({
    mutationFn: (join: boolean) => (join ? api.communities.join(c.id) : api.communities.leave(c.id)),
    onMutate: (join) => {
      const previous = client.getQueryData<CommunityDetail>(detailKey);
      const approval = c.joinPolicy === 'approval';
      setDetail((d) => ({
        ...d,
        me: join ? { role: 'member', status: approval ? 'pending' : 'active' } : null,
        memberCount: d.memberCount + (join ? (approval ? 0 : 1) : d.me?.status === 'active' ? -1 : 0),
      }));
      if (join && !approval) {
        celebrate();
        showToast({ message: tNow('social.community.welcome', { name: c.name }), icon: 'sparkles' });
      }
      return { previous };
    },
    onSuccess: (mine, join) => {
      if (mine) setDetail((d) => ({ ...d, me: mine }));
      if (join) {
        track('community_joined', { entityType: 'community', entityId: c.id });
        if (mine?.status === 'pending') {
          haptics.success();
          showToast({ message: tNow('social.community.requestSent'), icon: 'hourglass' });
        } else if (c.joinPolicy === 'approval') {
          celebrate();
          showToast({ message: tNow('social.community.welcome', { name: c.name }), icon: 'sparkles' });
        }
        void maybeAskForPush();
      }
      void refetch();
      refreshLists();
    },
    onError: (error, join, context) => {
      if (context?.previous) client.setQueryData(detailKey, context.previous);
      failToast(error, () => membership.mutate(join));
    },
  });

  const join = () => requireSignIn('generic', () => membership.mutate(true));
  const leave = () => {
    if (isOwner) {
      haptics.warning();
      showToast({ message: t('social.community.ownerCantLeave'), icon: 'information-circle' });
      return;
    }
    ask({ title: t('social.community.leaveTitle', { name: c.name }), body: t('social.community.leaveBody'), confirmLabel: t('social.community.leave'), destructive: true, onConfirm: () => membership.mutate(false) });
  };

  const patchPosts = (patch: (items: CommunityPost[]) => CommunityPost[]) => {
    client.setQueryData<InfiniteData<Page<CommunityPost>>>(keys.communityPosts(c.id), (data) =>
      data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: patch(p.items) })) } : data,
    );
  };

  const publish = (draft: PostDraft) => {
    if (!me) return;
    const body = { body: draft.body, imageId: draft.image?.id, eventId: draft.event?.id };
    const key = postKeys(body);
    const temp: CommunityPost = { id: `sending-${key}`, author: me, body: draft.body, image: draft.image, event: draft.event, pinned: false, createdAt: new Date().toISOString(), canDelete: false };
    setSending((s) => [temp, ...s.filter((p) => p.id !== temp.id)]);
    haptics.tick();
    const send = () => {
      void api
        .request<CommunityPost>('POST', `/v1/communities/${encodeURIComponent(c.id)}/posts`, { body, idempotencyKey: key })
        .then((post) => {
          client.setQueryData<InfiniteData<Page<CommunityPost>>>(keys.communityPosts(c.id), (data) => {
            if (!data) return data;
            const [first, ...rest] = data.pages;
            if (!first) return data;
            const items = first.items.filter((p) => p.id !== post.id);
            const pinned = items.filter((p) => p.pinned);
            return { ...data, pages: [{ ...first, items: [...pinned, post, ...items.filter((p) => !p.pinned)] }, ...rest] };
          });
          setSending((s) => s.filter((p) => p.id !== temp.id));
          haptics.success();
          showToast({ message: tNow('social.community.posted'), icon: 'checkmark-circle' });
        })
        .catch((error) => {
          setSending((s) => s.filter((p) => p.id !== temp.id));
          failToast(error, () => {
            setSending((s) => [temp, ...s]);
            send();
          });
        });
    };
    send();
  };

  const removePost = useMutation({
    mutationFn: (post: CommunityPost) => api.communities.removePost(c.id, post.id),
    onMutate: (post) => {
      const previous = client.getQueryData(keys.communityPosts(c.id));
      patchPosts((items) => items.filter((p) => p.id !== post.id));
      return { previous };
    },
    onSuccess: () => showToast({ message: tNow('social.community.postDeleted'), icon: 'trash' }),
    onError: (error, post, context) => {
      client.setQueryData(keys.communityPosts(c.id), context?.previous);
      failToast(error, () => removePost.mutate(post));
    },
  });

  const pin = useMutation({
    mutationFn: (post: CommunityPost) => (post.pinned ? api.communities.unpinPost(c.id, post.id) : api.communities.pinPost(c.id, post.id)),
    onSuccess: () => {
      haptics.success();
      void posts.refetch();
    },
    onError: (error, post) => {
      if (isStatus(error, 409)) showToast({ message: tNow('social.community.pinLimit'), icon: 'pin' });
      else failToast(error, () => pin.mutate(post));
    },
  });

  const memberKeys = { active: keys.communityMembers(c.id, 'active'), pending: keys.communityMembers(c.id, 'pending') };
  const member = useMutation({
    mutationFn: ({ user, change }: MemberChange) =>
      change.status === 'removed' ? api.communities.removeMember(c.id, user.id) : api.communities.setMember(c.id, user.id, change),
    onMutate: ({ user, change }) => {
      const previous = { pending: client.getQueryData(memberKeys.pending), active: client.getQueryData(memberKeys.active) };
      if (change.status) {
        client.setQueryData<Page<CommunityMember>>(memberKeys.pending, (d) => (d ? { ...d, items: d.items.filter((m) => m.user.id !== user.id) } : d));
        if (change.status !== 'active') {
          client.setQueryData<InfiniteData<Page<CommunityMember>>>(memberKeys.active, (d) =>
            d ? { ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.filter((m) => m.user.id !== user.id) })) } : d,
          );
        }
      }
      return { previous };
    },
    onSuccess: (_d, { user, change, wasPending }) => {
      haptics.success();
      const name = user.displayName;
      if (change.status === 'active') showToast({ message: tNow('social.community.approved', { name }), icon: 'person-add' });
      else if (change.status === 'banned') showToast({ message: tNow('social.community.bannedToast', { name }), icon: 'ban' });
      else if (change.status === 'removed') showToast({ message: wasPending ? tNow('social.community.declined') : tNow('social.community.removed', { name }), icon: 'person-remove' });
      void client.invalidateQueries({ queryKey: memberKeys.active });
      void client.invalidateQueries({ queryKey: memberKeys.pending });
      void refetch();
    },
    onError: (error, variables, context) => {
      client.setQueryData(memberKeys.pending, context?.previous.pending);
      client.setQueryData(memberKeys.active, context?.previous.active);
      failToast(error, () => member.mutate(variables), errorText(error));
    },
  });

  const attach = useMutation({
    mutationFn: ({ eventId, remove }: { eventId: string; remove?: boolean }) => (remove ? api.communities.detachEvent(c.id, eventId) : api.communities.attachEvent(c.id, eventId)),
    onSuccess: (_d, { remove }) => {
      haptics.success();
      if (!remove) showToast({ message: tNow('social.community.eventAdded'), icon: 'calendar' });
      void events.refetch();
    },
    onError: (error, variables) => failToast(error, () => attach.mutate(variables), errorText(error)),
  });

  const sendInvites = async (ids: string[]) => {
    try {
      const { invited } = await api.communities.invite(c.id, ids);
      setInvite(false);
      haptics.success();
      track('invite_sent', { entityType: 'community', entityId: c.id });
      showToast({ message: invited > 0 ? tp('social.plan.invitesSent', invited) : t('social.plan.nobodyInvited'), icon: 'paper-plane' });
    } catch (error) {
      failToast(error);
    }
  };

  // Communities waiting for review (or hidden) are only visible to their team: nothing public can happen in them yet.
  const live = !c.status || c.status === 'active';
  const open = c.visibility === 'public' && c.joinPolicy === 'open';
  const canInvite = live && ((isMember && open) || moderator);
  const share = () => void shareLink(c.name, `/${c.citySlug}/communities/${c.slug}`);

  const menuActions: SheetAction[] = [
    ...(live ? [{ key: 'share', label: t('social.community.share'), icon: 'share-outline' as const, onPress: share }] : []),
    ...(isMember ? [{ key: 'chat', label: t('social.community.chat'), icon: 'chatbubbles-outline' as const, onPress: () => openChat({ kind: 'community', id: c.id }) }] : []),
    ...(canInvite ? [{ key: 'invite', label: t('social.community.invite'), icon: 'person-add-outline' as const, onPress: () => setInvite(true) }] : []),
    ...(c.canEdit ? [{ key: 'edit', label: t('social.community.edit'), icon: 'create-outline' as const, onPress: () => go(`/create/community?editId=${c.id}`) }] : []),
    ...(isMember && !isOwner ? [{ key: 'leave', label: t('social.community.leave'), icon: 'exit-outline' as const, destructive: true, onPress: leave }] : []),
    ...(!isOwner ? [{ key: 'report', label: t('social.community.report'), icon: 'flag-outline' as const, destructive: true, onPress: () => requireSignIn('generic', () => setReport({ type: 'community', id: c.id })) }] : []),
  ];

  const postActions: SheetAction[] = postMenu
    ? [
        ...(moderator ? [{ key: 'pin', label: postMenu.pinned ? t('social.community.unpin') : t('social.community.pin'), icon: 'pin-outline' as const, onPress: () => pin.mutate(postMenu) }] : []),
        ...(postMenu.canDelete
          ? [
              {
                key: 'delete',
                label: t('social.community.deletePost'),
                icon: 'trash-outline' as const,
                destructive: true,
                onPress: () => ask({ title: t('social.community.deletePostTitle'), confirmLabel: t('common.delete'), destructive: true, onConfirm: () => removePost.mutate(postMenu) }),
              },
            ]
          : []),
        ...(postMenu.author.id !== me?.id
          ? [
              { key: 'report', label: t('social.community.reportPost'), icon: 'flag-outline' as const, destructive: true, onPress: () => setReport({ type: 'community_post', id: postMenu.id, blockUser: { id: postMenu.author.id, name: postMenu.author.displayName } }) },
              {
                key: 'block',
                label: t('social.profile.blockName', { name: postMenu.author.displayName }),
                icon: 'ban-outline' as const,
                destructive: true,
                onPress: () =>
                  ask({ title: t('social.profile.blockTitle', { name: postMenu.author.displayName }), body: t('social.profile.blockBody'), confirmLabel: t('social.profile.block'), destructive: true, onConfirm: () => void blockUser({ id: postMenu.author.id, name: postMenu.author.displayName }) }),
              },
            ]
          : []),
      ]
    : [];

  const memberActions: SheetAction[] = memberMenu
    ? [
        { key: 'profile', label: t('social.chat.profile'), icon: 'person-outline', onPress: () => go(paths.user(memberMenu.user.username)) },
        ...(isOwner && memberMenu.role === 'member' ? [{ key: 'promote', label: t('social.community.promote'), icon: 'shield-outline' as const, onPress: () => member.mutate({ user: memberMenu.user, change: { role: 'moderator' } }) }] : []),
        ...(isOwner && memberMenu.role === 'moderator' ? [{ key: 'demote', label: t('social.community.demote'), icon: 'shield-half-outline' as const, onPress: () => member.mutate({ user: memberMenu.user, change: { role: 'member' } }) }] : []),
        ...(isOwner
          ? [
              {
                key: 'owner',
                label: t('social.community.makeOwner'),
                icon: 'key-outline' as const,
                onPress: () =>
                  ask({ title: t('social.community.makeOwnerTitle', { name: memberMenu.user.displayName }), body: t('social.community.makeOwnerBody'), confirmLabel: t('social.community.makeOwner'), onConfirm: () => member.mutate({ user: memberMenu.user, change: { role: 'owner' } }) }),
              },
            ]
          : []),
        ...(isOwner || memberMenu.role === 'member'
          ? [
              {
                key: 'remove',
                label: t('social.community.remove'),
                icon: 'person-remove-outline' as const,
                destructive: true,
                onPress: () =>
                  ask({ title: t('social.community.removeTitle', { name: memberMenu.user.displayName }), body: t('social.community.removeBody'), confirmLabel: t('common.remove'), destructive: true, onConfirm: () => member.mutate({ user: memberMenu.user, change: { status: 'removed' } }) }),
              },
              {
                key: 'ban',
                label: t('social.community.ban'),
                icon: 'ban-outline' as const,
                destructive: true,
                onPress: () =>
                  ask({ title: t('social.community.banTitle', { name: memberMenu.user.displayName }), body: t('social.community.banBody'), confirmLabel: t('social.community.ban'), destructive: true, onConfirm: () => member.mutate({ user: memberMenu.user, change: { status: 'banned' } }) }),
              },
            ]
          : []),
      ]
    : [];

  const decline = (user: UserSummary) =>
    ask({
      title: t('social.community.declineTitle', { name: user.displayName }),
      body: t('social.community.declineBody'),
      confirmLabel: t('social.community.declineRequest'),
      onConfirm: () => member.mutate({ user, change: { status: 'removed' }, wasPending: true }),
      alternative: { label: t('social.community.declineBan'), onPress: () => member.mutate({ user, change: { status: 'banned' }, wasPending: true }) },
    });

  // Rows of the single virtualised list, by tab.
  const rows: Row[] = [];
  if (tab === 'posts') {
    if (!isMember && !(signedIn && moderator)) rows.push({ type: 'gate' });
    else {
      if (isMember && live) rows.push({ type: 'composer' });
      sending.forEach((post) => rows.push({ type: 'post', post, pending: true }));
      if (posts.isPending) rows.push({ type: 'loading' });
      else posts.items.forEach((post) => rows.push({ type: 'post', post }));
      if (!posts.isPending && !posts.items.length && !sending.length) rows.push({ type: 'empty', tab });
    }
  } else if (tab === 'events') {
    if (events.isPending) rows.push({ type: 'loading' });
    else events.items.forEach((event) => rows.push({ type: 'event', event }));
    if (!events.isPending && !events.items.length) rows.push({ type: 'empty', tab });
  } else if (tab === 'members') {
    if (members.isPending) rows.push({ type: 'loading' });
    else members.items.forEach((m) => rows.push({ type: 'member', member: m }));
    if (!members.isPending && !members.items.length) rows.push({ type: 'empty', tab });
  } else rows.push({ type: 'about' });

  const tabs: { value: Tab; label: string }[] = [
    { value: 'posts', label: t('social.community.posts') },
    { value: 'events', label: t('social.community.events') },
    { value: 'about', label: t('social.community.about') },
    ...(isMember || moderator ? [{ value: 'members' as const, label: t('social.community.members') }] : []),
  ];

  const header = (
    <View>
      <Animated.View {...sharedCover('community', c.id)} style={[styles.cover, { paddingTop: insets.top }]}>
        {cover ? <Img image={cover} size="lg" style={StyleSheet.absoluteFill} /> : <PlaceArt seed={c.id} categoryId={c.category?.id} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={[colors.overlay, 'transparent']} style={styles.scrim} />
        <CreditButton image={cover} />
      </Animated.View>
      <View style={styles.info}>
        <View style={styles.badges}>
          {c.category ? <Badge tone="violet" label={c.category.name} /> : null}
          {c.visibility === 'private' ? <Badge icon="lock-closed" label={t('social.community.private_label')} /> : null}
          {c.joinPolicy === 'approval' ? <Badge icon="shield-checkmark" label={t('social.community.approval_label')} /> : null}
          {c.confidence === 'demo' ? <Badge label={t('common.sample')} /> : null}
        </View>
        <Text variant="headline" accessibilityRole="header">
          {c.name}
        </Text>
        {!live ? (
          <Animated.View entering={FadeInDown.springify()} testID="community-status" accessibilityLiveRegion="polite" style={[styles.requests, { backgroundColor: c.status === 'removed' ? colors.dangerSoft : colors.violetSoft }]}>
            <Icon name={c.status === 'pending_review' ? 'hourglass-outline' : c.status === 'hidden' ? 'eye-off-outline' : 'close-circle-outline'} size={22} />
            <Text variant="secondary" style={styles.flex}>
              {c.status === 'pending_review' ? t('social.community.statusPending') : c.status === 'hidden' ? t('social.community.statusHidden') : t('social.community.statusRemoved')}
            </Text>
          </Animated.View>
        ) : null}
        <View style={styles.memberLine}>
          <AvatarStack users={c.memberSample} size={24} max={4} />
          <Text variant="meta" tone="secondary">
            {tp('cards.members', c.memberCount)}
          </Text>
        </View>
        {c.description ? (
          <Text variant="secondary" numberOfLines={3}>
            {c.description}
          </Text>
        ) : null}
        <Animated.View layout={LinearTransition.springify()} style={styles.actions}>
          {status === 'banned' ? (
            <Text tone="danger" variant="secondary">
              {t('social.community.banned')}
            </Text>
          ) : isMember ? (
            <>
              <Button testID="community-chat" style={styles.flex} size="md" icon="chatbubbles" label={t('social.community.chat')} onPress={() => openChat({ kind: 'community', id: c.id })} />
              {canInvite ? <Button style={styles.flex} size="md" icon="person-add" variant="secondary" label={t('social.community.invite')} onPress={() => setInvite(true)} /> : null}
            </>
          ) : status === 'pending' ? (
            <Button
              style={styles.flex}
              size="md"
              variant="secondary"
              icon="hourglass-outline"
              label={`${t('social.community.requested')} · ${t('social.community.cancelRequest')}`}
              loading={membership.isPending}
              onPress={() => membership.mutate(false)}
            />
          ) : (
            <Button testID="community-join" style={styles.flex} size="md" icon="add" label={c.joinPolicy === 'approval' ? t('social.community.requestJoin') : t('social.community.join')} loading={membership.isPending} onPress={join} />
          )}
        </Animated.View>
        {moderator && pending.data && pending.data.items.length > 0 ? (
          <Animated.View entering={FadeInDown.springify()}>
            <PressableScale testID="community-requests" kind="card" onPress={() => setRequests(true)} accessibilityLabel={tp('social.community.requests', pending.data.items.length)} style={[styles.requests, { backgroundColor: colors.violetSoft }]}>
              <AvatarStack users={pending.data.items.map((m) => m.user)} size={28} max={3} />
              <Text variant="bodyStrong" style={styles.flex}>
                {tp('social.community.requests', pending.data.items.length)}
              </Text>
              <Icon name="chevron-forward" size={18} />
            </PressableScale>
          </Animated.View>
        ) : null}
        <SegmentedControl segments={tabs} value={tab} onChange={setTab} />
      </View>
    </View>
  );

  return (
    <View testID="community-detail" style={[styles.screen, { backgroundColor: colors.background }]}>
      {focused && overCover ? <StatusBar style="light" /> : null}
      <RefreshList
        listRef={listRef}
        data={rows}
        contentContainerStyle={centred(maxWidths.column)}
        keyExtractor={(row, i) => (row.type === 'post' ? row.post.id : row.type === 'event' ? row.event.id : row.type === 'member' ? row.member.user.id : `${row.type}-${i}`)}
        ListHeaderComponent={header}
        onRefresh={() => Promise.all([refetch(), isMember ? posts.refetch() : null, moderator ? pending.refetch() : null])}
        onEndReached={tab === 'posts' ? posts.loadMore : tab === 'events' ? events.loadMore : tab === 'members' ? members.loadMore : undefined}
        loadingMore={posts.isFetchingNextPage || events.isFetchingNextPage || members.isFetchingNextPage}
        renderItem={({ item, index }) => {
          switch (item.type) {
            case 'composer':
              return (
                <PressableScale testID="community-compose" kind="card" onPress={() => setCompose(true)} accessibilityLabel={t('social.community.newPost')} style={[styles.compose, { backgroundColor: colors.surfaceRaised }]}>
                  {me ? <Avatar user={me} size={36} /> : null}
                  <Text tone="tertiary" style={styles.flex} numberOfLines={1}>
                    {t('social.community.postPlaceholder')}
                  </Text>
                  <Icon name="image-outline" color={colors.violet} />
                </PressableScale>
              );
            case 'post':
              return (
                <Entrance index={index} style={styles.row}>
                  <PostCard post={item.post} pending={item.pending} onMenu={setPostMenu} />
                </Entrance>
              );
            case 'event':
              return (
                <Entrance index={index} style={styles.row}>
                  <EventCard event={item.event} variant="compact" onPress={() => go(paths.event(item.event.citySlug, item.event.slug))} />
                  {moderator ? <Button label={t('social.community.removeEvent')} variant="ghost" size="md" onPress={() => attach.mutate({ eventId: item.event.id, remove: true })} /> : null}
                </Entrance>
              );
            case 'member':
              return (
                <View style={styles.row}>
                  <UserRow
                    user={item.member.user}
                    onPress={() => go(paths.user(item.member.user.username))}
                    subtitle={item.member.role === 'owner' ? t('social.community.owner') : item.member.role === 'moderator' ? t('social.community.moderator') : `@${item.member.user.username}`}
                    trailing={
                      moderator && item.member.user.id !== me?.id && item.member.role !== 'owner' ? (
                        <IconButton icon="ellipsis-horizontal" label={`${t('social.common.more')}: ${item.member.user.displayName}`} onPress={() => setMemberMenu(item.member)} />
                      ) : item.member.role !== 'member' ? (
                        <Icon name="shield-checkmark" size={18} color={colors.violet} />
                      ) : undefined
                    }
                  />
                </View>
              );
            case 'about':
              return (
                <View style={[styles.row, styles.about]}>
                  {c.description ? <Text variant="body">{c.description}</Text> : null}
                  <Text variant="meta" tone="secondary">
                    {t('social.community.since', { date: fullDate(c.createdAt, lang) })}
                  </Text>
                  {c.owner ? (
                    <View>
                      <Text variant="subsection">{t('social.community.owner')}</Text>
                      <UserRow user={c.owner} onPress={() => go(paths.user(c.owner!.username))} />
                    </View>
                  ) : null}
                  {c.moderators.length ? (
                    <View>
                      <Text variant="subsection">{t('social.community.moderators')}</Text>
                      {c.moderators.map((u) => (
                        <UserRow key={u.id} user={u} onPress={() => go(paths.user(u.username))} />
                      ))}
                    </View>
                  ) : null}
                  {live ? <Button label={t('social.community.share')} variant="secondary" icon="share-outline" onPress={share} /> : null}
                </View>
              );
            case 'gate':
              return (
                <EmptyState
                  compact
                  illustration="no-communities"
                  title={t('social.community.posts')}
                  body={status === 'pending' ? t('social.community.pendingSee') : t('social.community.joinToSee')}
                  actionLabel={!status ? (c.joinPolicy === 'approval' ? t('social.community.requestJoin') : t('social.community.join')) : undefined}
                  onAction={!status ? join : undefined}
                />
              );
            case 'loading':
              return <RowsSkeleton rows={3} />;
            case 'empty':
              if (item.tab === 'events') {
                return (
                  <EmptyState
                    compact
                    illustration="no-events"
                    title={t('social.community.noEventsTitle')}
                    body={t('social.community.noEventsBody')}
                    actionLabel={moderator ? t('social.community.addEvent') : undefined}
                    onAction={moderator ? () => setEventPicker(true) : undefined}
                  />
                );
              }
              if (item.tab === 'members') return <EmptyState compact illustration="no-communities" title={t('social.community.members')} body={t('social.community.emptyMembers')} />;
              return posts.isError ? (
                <LoadError error={posts.error} onRetry={() => void posts.refetch()} />
              ) : (
                <EmptyState
                  compact
                  illustration="no-activity"
                  title={t('social.community.noPostsTitle')}
                  body={live ? t('social.community.noPostsBody') : t('social.community.notLive')}
                  actionLabel={live ? t('social.community.newPost') : undefined}
                  onAction={live ? () => setCompose(true) : undefined}
                />
              );
          }
        }}
        ListFooterComponent={
          tab === 'events' && moderator && events.items.length > 0 ? (
            <Button label={t('social.community.addEvent')} variant="secondary" icon="add" onPress={() => setEventPicker(true)} style={styles.row} />
          ) : undefined
        }
      />
      <View style={[styles.floating, { top: insets.top + space[1] }]} pointerEvents="box-none">
        <IconButton icon="arrow-back" label={t('common.back')} background={colors.surfaceRaised} onPress={() => goBack('/communities')} />
        <IconButton icon="ellipsis-horizontal" label={t('social.common.more')} testID="community-more" background={colors.surfaceRaised} onPress={() => setMenu(true)} />
      </View>

      {me ? <Composer visible={compose} onClose={() => setCompose(false)} author={me} cityId={cityId} initial={null} onSubmit={publish} /> : null}
      <ActionSheet visible={menu} onClose={() => setMenu(false)} title={c.name} actions={menuActions} />
      <ActionSheet visible={postMenu !== null} onClose={() => setPostMenu(null)} actions={postActions} />
      <ActionSheet visible={memberMenu !== null} onClose={() => setMemberMenu(null)} title={memberMenu?.user.displayName} actions={memberActions} />
      <Sheet visible={requests} onClose={() => setRequests(false)} title={t('social.community.requestsTitle')}>
        <View style={styles.requestList}>
          {(pending.data?.items ?? []).map((m) => (
            <View key={m.user.id} style={styles.requestRow}>
              <Avatar user={m.user} size={40} />
              <Text variant="bodyStrong" style={styles.flex} numberOfLines={2}>
                {m.user.displayName}
              </Text>
              <Button label={t('social.community.approve')} size="md" onPress={() => member.mutate({ user: m.user, change: { status: 'active' }, wasPending: true })} />
              <IconButton icon="close" label={`${t('social.community.declineRequest')}: ${m.user.displayName}`} onPress={() => decline(m.user)} />
            </View>
          ))}
          {pending.data && !pending.data.items.length ? (
            <Text tone="secondary" align="center">
              {t('social.community.noRequests')}
            </Text>
          ) : null}
        </View>
      </Sheet>
      <EventPicker visible={eventPicker} onClose={() => setEventPicker(false)} cityId={cityId} onPick={(e) => attach.mutate({ eventId: e.id })} />
      <PeoplePicker visible={invite} onClose={() => setInvite(false)} title={t('social.community.inviteTitle')} exclude={c.memberSample.map((u) => u.id)} onSubmit={sendInvites} />
      <ReportSheet target={report} onClose={() => setReport(null)} onBlock={(user) => void blockUser(user)} />
      {dialog}
      {confetti}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  cover: { aspectRatio: 16 / 10, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, height: 96 },
  floating: { position: 'absolute', left: space[2], right: space[2], flexDirection: 'row', justifyContent: 'space-between' },
  info: { padding: space[4], gap: space[2] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[1] },
  memberLine: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 28 },
  actions: { flexDirection: 'row', gap: space[2] },
  requests: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[3], minHeight: 56 },
  compose: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginHorizontal: space[4], marginBottom: space[3], borderRadius: radius.card, padding: space[3], minHeight: 60 },
  row: { paddingHorizontal: space[4], paddingBottom: space[3] },
  about: { gap: space[4] },
  requestList: { gap: space[2], paddingBottom: space[3] },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 56 },
});
