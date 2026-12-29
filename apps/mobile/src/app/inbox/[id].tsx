import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type Conversation, type Message } from '@irl/shared';
import { api } from '@/api/client';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { routeForTarget } from '@/linking/parse';
import { PressableScale } from '@/motion/PressableScale';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { EmptyState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { useActivePoll } from '@/features/social/kit/data';
import { go, goBack, paths } from '@/features/social/kit/nav';
import { failToast } from '@/features/social/kit/errors';
import { dayHeading, sameDay } from '@/features/social/kit/time';
import { ActionSheet, useConfirm, type SheetAction } from '@/features/social/kit/actions';
import { DetailSkeleton, LoadError, SignedOut } from '@/features/social/kit/states';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { blockUser } from '@/features/social/kit/block';
import { useConversation } from '@/features/social/chat/conversations';
import { ConversationAvatar } from '@/features/social/chat/ConversationAvatar';
import { Bubble, PendingBubble } from '@/features/social/chat/Bubble';
import { ChatComposer } from '@/features/social/chat/ChatComposer';
import {
  discardMessage, fetchThread, loadOlder, markRead, outbox, resyncThread, retryMessage, sendMessage, setMuted, threadKey, type Outgoing, type Thread,
} from '@/features/social/chat/thread';

type Row =
  | { type: 'message'; key: string; message: Message; mine: boolean; showName: boolean; showAvatar: boolean; showSent: boolean }
  | { type: 'pending'; key: string; item: Outgoing }
  | { type: 'day'; key: string; at: string };

/** Newest first, for an inverted list: day separators follow the oldest message of their day. */
function buildRows(messages: Message[], pending: Outgoing[], meId: string | undefined, group: boolean): Row[] {
  const rows: Row[] = [];
  for (let i = pending.length - 1; i >= 0; i--) rows.push({ type: 'pending', key: pending[i]!.clientMsgId, item: pending[i]! });
  const newestMine = [...messages].reverse().find((m) => m.sender?.id === meId && m.kind === 'text' && !m.deleted)?.id;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    const older = messages[i - 1];
    const newer = messages[i + 1];
    const mine = message.sender?.id === meId;
    const newDay = !older || !sameDay(older.createdAt, message.createdAt);
    const firstOfCluster = newDay || older?.sender?.id !== message.sender?.id || older?.kind === 'system';
    const lastOfCluster = !newer || newer.sender?.id !== message.sender?.id || newer.kind === 'system' || !sameDay(newer.createdAt, message.createdAt);
    rows.push({
      type: 'message',
      key: `m${message.id}`,
      message,
      mine,
      showName: group && !mine && firstOfCluster,
      showAvatar: !mine && lastOfCluster,
      showSent: mine && message.id === newestMine && !pending.length,
    });
    if (newDay) rows.push({ type: 'day', key: `d${message.id}`, at: message.createdAt });
  }
  return rows;
}

export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSession().status === 'signedIn';
  if (!signedIn) {
    return (
      <Screen back>
        <SignedOut />
      </Screen>
    );
  }
  return <ThreadView key={id} id={id} />;
}

function Header({ conversation, onMute, onMenu }: { conversation: Conversation | null | undefined; onMute: () => void; onMenu: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const openDetails = () => {
    if (conversation) go(routeForTarget(conversation.target));
  };
  return (
    <View style={[styles.header, { paddingTop: insets.top, borderBottomColor: colors.border, backgroundColor: colors.background }]}>
      <IconButton icon="arrow-back" label={t('common.back')} onPress={() => goBack('/inbox')} />
      {conversation ? (
        <PressableScale testID="chat-title" onPress={openDetails} accessibilityLabel={`${conversation.title}. ${t('social.chat.details')}`} style={styles.titlePress}>
          <ConversationAvatar conversation={conversation} size={36} />
          <View style={styles.flex}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {conversation.title}
            </Text>
            <Text variant="caption" tone="secondary" numberOfLines={1}>
              {conversation.kind === 'dm' ? (conversation.subtitle ?? t('social.chat.kind_dm')) : t(`social.chat.kind_${conversation.kind}`)}
            </Text>
          </View>
        </PressableScale>
      ) : (
        <Text variant="subsection" style={styles.flex}>
          {t('social.chat.title')}
        </Text>
      )}
      {conversation ? (
        <IconButton
          testID="chat-mute"
          icon={conversation.muted ? 'notifications-off' : 'notifications-outline'}
          label={conversation.muted ? t('social.chat.unmute') : t('social.chat.mute')}
          onPress={onMute}
        />
      ) : null}
      <IconButton icon="ellipsis-horizontal" label={t('social.common.more')} testID="chat-more" onPress={onMenu} />
    </View>
  );
}

function ThreadView({ id }: { id: string }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const client = useQueryClient();
  const me = useSession().user;
  const focused = useIsFocused();
  const poll = useActivePoll(3000);
  const conversation = useConversation(id, true);
  const thread = useQuery({ queryKey: threadKey(id), queryFn: () => fetchThread(id), refetchInterval: poll, staleTime: 0, gcTime: 30 * 60_000 });
  const allPending = outbox.use((s) => s.items);
  const blocked = outbox.use((s) => s.blocked[id]);
  const list = useRef<FlatList<Row>>(null);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [older, setOlder] = useState(false);
  const [selected, setSelected] = useState<Message | null>(null);
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const { ask, dialog } = useConfirm();

  const messages = thread.data?.items ?? [];
  const lastId = messages.at(-1)?.id ?? 0;
  if (baseline === null && thread.data) setBaseline(lastId);
  const c = conversation.data;
  const pending = allPending.filter((o) => o.conversationId === id);
  const rows = buildRows(messages, pending, me?.id, c ? c.kind !== 'dm' : true);

  useFocusEffect(
    useCallback(() => {
      if (client.getQueryData(threadKey(id))) void resyncThread(id).catch(() => undefined);
    }, [client, id]),
  );

  useEffect(() => {
    if (!focused || !lastId) return;
    const timer = setTimeout(() => void markRead(id, lastId), 400);
    return () => clearTimeout(timer);
  }, [focused, id, lastId]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const up = e.nativeEvent.contentOffset.y > 240;
    if (up && anchor === null) setAnchor(lastId);
    else if (!up && anchor !== null) setAnchor(null);
  };

  const toggleMute = () => {
    if (!c) return;
    void setMuted(c, !c.muted)
      .then(() => showToast({ message: tNow(c.muted ? 'social.chat.unmutedToast' : 'social.chat.mutedToast'), icon: c.muted ? 'notifications' : 'notifications-off' }))
      .catch((error) => failToast(error));
  };

  const remove = async (message: Message) => {
    const key = threadKey(id);
    const previous = client.getQueryData<Thread>(key);
    client.setQueryData<Thread>(key, (data) => (data ? { ...data, items: data.items.map((m) => (m.id === message.id ? { ...m, deleted: true, body: '' } : m)) } : data));
    try {
      await api.conversations.removeMessage(id, message.id);
      haptics.toggle();
    } catch (error) {
      client.setQueryData(key, previous);
      failToast(error, () => void remove(message));
    }
  };

  const person = c?.kind === 'dm' ? c.participants[0] : undefined;
  const menuActions: SheetAction[] = [
    ...(c ? [{ key: 'details', label: person ? t('social.chat.profile') : t('social.chat.details'), icon: 'information-circle-outline' as const, onPress: () => go(routeForTarget(c.target)) }] : []),
    ...(c ? [{ key: 'mute', label: c.muted ? t('social.chat.unmute') : t('social.chat.mute'), icon: c.muted ? ('notifications' as const) : ('notifications-off' as const), onPress: toggleMute }] : []),
    ...(person
      ? [
          { key: 'report', label: t('social.profile.report'), icon: 'flag-outline' as const, destructive: true, onPress: () => setReport({ type: 'user', id: person.id, blockUser: { id: person.id, name: person.displayName } }) },
          {
            key: 'block',
            label: t('social.profile.blockName', { name: person.displayName }),
            icon: 'ban-outline' as const,
            destructive: true,
            onPress: () =>
              ask({
                title: t('social.profile.blockTitle', { name: person.displayName }),
                body: t('social.profile.blockBody'),
                confirmLabel: t('social.profile.block'),
                destructive: true,
                onConfirm: () => void blockUser({ id: person.id, name: person.displayName }).then((ok) => ok && goBack('/inbox')),
              }),
          },
        ]
      : []),
  ];

  const messageActions: SheetAction[] = selected
    ? [
        {
          key: 'copy',
          label: t('social.chat.copy'),
          icon: 'copy-outline',
          onPress: () => {
            void Clipboard.setStringAsync(selected.body).then(() => showToast({ message: tNow('social.chat.copied'), icon: 'copy' }));
          },
        },
        ...(selected.sender?.id === me?.id
          ? [{ key: 'delete', label: t('social.chat.delete'), icon: 'trash-outline' as const, destructive: true, onPress: () => ask({ title: t('social.chat.deleteTitle'), confirmLabel: t('common.delete'), destructive: true, onConfirm: () => void remove(selected) }) }]
          : [
              ...(c?.canModerate
                ? [
                    {
                      key: 'remove',
                      label: t('social.chat.remove'),
                      icon: 'trash-outline' as const,
                      destructive: true,
                      onPress: () => ask({ title: t('social.chat.removeTitle'), body: t('social.chat.removeBody'), confirmLabel: t('common.remove'), destructive: true, onConfirm: () => void remove(selected) }),
                    },
                  ]
                : []),
              {
                key: 'report',
                label: t('social.chat.report'),
                icon: 'flag-outline' as const,
                destructive: true,
                onPress: () => setReport({ type: 'message', id: String(selected.id), blockUser: selected.sender ? { id: selected.sender.id, name: selected.sender.displayName } : undefined }),
              },
            ]),
      ]
    : [];

  const openSender = useCallback((username: string) => go(paths.user(username)), []);
  const unreadBelow = anchor !== null && lastId > anchor;

  return (
    <View testID="chat-thread" style={[styles.screen, { backgroundColor: colors.background }]}>
      <Header conversation={c} onMute={toggleMute} onMenu={() => setMenu(true)} />
      <KeyboardAvoidingView behavior="padding" automaticOffset style={styles.flex}>
        {thread.isPending ? (
          <View style={styles.flex}>
            <DetailSkeleton />
          </View>
        ) : thread.isError && !thread.data ? (
          <View style={styles.flex}>
            <LoadError error={thread.error} onRetry={() => void thread.refetch()} />
          </View>
        ) : !rows.length ? (
          <View style={styles.center}>
            <EmptyState compact illustration="no-activity" title={c?.title ?? t('social.chat.title')} body={t('social.chat.sayHi')} />
          </View>
        ) : (
          <View style={styles.flex}>
            <FlatList
              ref={list}
              inverted
              data={rows}
              keyExtractor={(r) => r.key}
              onScroll={onScroll}
              scrollEventThrottle={32}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.list}
              maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
              onEndReachedThreshold={0.4}
              onEndReached={() => {
                if (!thread.data?.hasOlder || older) return;
                setOlder(true);
                void loadOlder(id)
                  .catch((error) => failToast(error))
                  .finally(() => setOlder(false));
              }}
              ListFooterComponent={older ? <ActivityIndicator style={styles.older} accessibilityLabel={t('social.chat.loadOlder')} /> : undefined}
              renderItem={({ item }) => {
                if (item.type === 'day') {
                  return (
                    <Text variant="caption" tone="tertiary" weight={700} align="center" style={styles.day}>
                      {dayHeading(item.at, lang)}
                    </Text>
                  );
                }
                if (item.type === 'pending') {
                  return <PendingBubble body={item.item.body} failed={item.item.status === 'failed'} onRetry={() => retryMessage(item.item.clientMsgId)} onDiscard={() => discardMessage(item.item.clientMsgId)} />;
                }
                return (
                  <Bubble
                    message={item.message}
                    mine={item.mine}
                    showName={item.showName}
                    showAvatar={item.showAvatar}
                    showSent={item.showSent}
                    animate={baseline !== null && item.message.id > baseline && !item.mine}
                    onLongPress={(m) => {
                      haptics.toggle();
                      setSelected(m);
                    }}
                    onPressSender={openSender}
                  />
                );
              }}
            />
            {unreadBelow ? (
              <Animated.View entering={FadeInDown.springify()} exiting={FadeOutDown} style={styles.pillWrap} pointerEvents="box-none">
                <PressableScale
                  haptic="tick"
                  onPress={() => {
                    list.current?.scrollToOffset({ offset: 0, animated: true });
                    setAnchor(null);
                  }}
                  accessibilityLabel={t('social.chat.newBelow')}
                  style={[styles.pill, { backgroundColor: colors.inverse }]}>
                  <Text variant="meta" tone="inverse">
                    {t('social.chat.newBelow')}
                  </Text>
                  <Icon name="arrow-down" size={16} color={colors.inverseText} />
                </PressableScale>
              </Animated.View>
            ) : null}
          </View>
        )}
        {blocked === 'readonly' || blocked === 'blocked' ? (
          <ReadOnlyBar text={blocked === 'readonly' ? t('social.chat.readOnly') : t('social.chat.cantMessage')} />
        ) : thread.data ? (
          <ChatComposer onSend={(text) => sendMessage(id, text)} notice={blocked === 'rate' ? t('social.chat.tooFast') : null} />
        ) : null}
      </KeyboardAvoidingView>
      <ActionSheet visible={menu} onClose={() => setMenu(false)} title={c?.title} actions={menuActions} />
      <ActionSheet visible={selected !== null} onClose={() => setSelected(null)} actions={messageActions} />
      <ReportSheet target={report} onClose={() => setReport(null)} onBlock={(u) => void blockUser(u).then((ok) => ok && goBack('/inbox'))} />
      {dialog}
    </View>
  );
}

function ReadOnlyBar({ text }: { text: string }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.readonly, { paddingBottom: insets.bottom + space[3], backgroundColor: colors.surfaceSunken, borderRadius: radius.card }]} accessibilityLiveRegion="polite">
      <Icon name="lock-closed" size={16} color={colors.textSecondary} />
      <Text variant="secondary" tone="secondary">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[2], paddingBottom: space[1], borderBottomWidth: StyleSheet.hairlineWidth },
  titlePress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 48 },
  list: { paddingVertical: space[2] },
  older: { paddingVertical: space[3] },
  day: { paddingVertical: space[3] },
  pillWrap: { position: 'absolute', bottom: space[3], left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: space[4], minHeight: 44 },
  readonly: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingTop: space[3], paddingHorizontal: space[4] },
});
