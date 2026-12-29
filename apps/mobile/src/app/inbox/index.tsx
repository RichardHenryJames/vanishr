import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, type Conversation } from '@irl/shared';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/ThemeProvider';
import { useT, tNow } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Entrance } from '@/motion/Entrance';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { EmptyState, ErrorState } from '@/ui/EmptyState';
import { showToast } from '@/ui/Toast';
import { useActivePoll } from '@/features/social/kit/data';
import { go, paths } from '@/features/social/kit/nav';
import { errorText, failToast } from '@/features/social/kit/errors';
import { timeAgo } from '@/features/social/kit/time';
import { ActionSheet } from '@/features/social/kit/actions';
import { RefreshList } from '@/features/social/kit/RefreshList';
import { RowsSkeleton, SignedOut } from '@/features/social/kit/states';
import { useConversations } from '@/features/social/chat/conversations';
import { ConversationAvatar } from '@/features/social/chat/ConversationAvatar';
import { setMuted } from '@/features/social/chat/thread';
import { queryClient } from '@/api/queryClient';
import { keys } from '@/features/social/kit/keys';

function preview(c: Conversation, meId: string | undefined, t: ReturnType<typeof useT>['t']): string {
  const last = c.lastMessage;
  if (!last) return c.subtitle ?? t(`social.chat.kind_${c.kind}`);
  if (last.deleted) return t('social.chat.deleted');
  if (last.kind === 'system') return last.body;
  if (last.sender?.id === meId) return `${t('social.chat.you')}: ${last.body}`;
  if (c.kind !== 'dm' && last.sender) return `${last.sender.displayName}: ${last.body}`;
  return last.body;
}

export default function Inbox() {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const { status, user } = useSession();
  const signedIn = status === 'signedIn';
  const poll = useActivePoll(8000);
  const list = useConversations({ enabled: signedIn, refetchInterval: poll });
  const [selected, setSelected] = useState<Conversation | null>(null);

  const toggleMute = (c: Conversation) => {
    void setMuted(c, !c.muted)
      .then(() => showToast({ message: tNow(c.muted ? 'social.chat.unmutedToast' : 'social.chat.mutedToast'), icon: c.muted ? 'notifications' : 'notifications-off' }))
      .catch((error) => failToast(error, () => toggleMute(c)));
  };

  return (
    <Screen title={t('social.chat.title')} back testID="inbox">
      {!signedIn ? (
        <SignedOut />
      ) : list.isPending ? (
        <RowsSkeleton />
      ) : list.isError && !list.items.length ? (
        <ErrorState title={t('social.common.errorTitle')} body={errorText(list.error)} onRetry={() => void list.refetch()} />
      ) : (
        <RefreshList
          data={list.items}
          keyExtractor={(c) => c.id}
          onRefresh={() => list.refetch()}
          onEndReached={list.loadMore}
          loadingMore={list.isFetchingNextPage}
          ListEmptyComponent={<EmptyState illustration="no-activity" title={t('social.chat.emptyTitle')} body={t('social.chat.emptyBody')} />}
          renderItem={({ item, index }) => {
            const unread = item.unreadCount > 0;
            const line = preview(item, user?.id, t);
            const when = item.lastMessage ? timeAgo(item.lastMessage.createdAt, lang) : '';
            return (
              <Entrance index={index}>
                <PressableScale
                  testID={`conversation-${index}`}
                  kind="card"
                  onPress={() => {
                    queryClient.setQueryData(keys.conversation(item.id), item);
                    go(paths.chat(item.id));
                  }}
                  onLongPress={() => setSelected(item)}
                  accessibilityLabel={[item.title, line, when, unread ? tp('social.chat.unreadCount', item.unreadCount) : '', item.muted ? t('social.chat.muted') : ''].filter(Boolean).join(', ')}
                  accessibilityActions={[{ name: 'mute', label: item.muted ? t('social.chat.unmute') : t('social.chat.mute') }]}
                  onAccessibilityAction={() => toggleMute(item)}
                  style={styles.row}>
                  <ConversationAvatar conversation={item} />
                  <View style={styles.flex}>
                    <View style={styles.line}>
                      <Text variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                        {item.title}
                      </Text>
                      <Text variant="caption" tone={unread ? 'violet' : 'tertiary'}>
                        {when}
                      </Text>
                    </View>
                    <View style={styles.line}>
                      <Text variant="secondary" tone={unread ? 'primary' : 'secondary'} weight={unread ? 700 : 500} numberOfLines={1} style={styles.flex}>
                        {line}
                      </Text>
                      {item.muted ? <Icon name="notifications-off-outline" size={16} color={colors.textTertiary} /> : null}
                      {unread ? (
                        <View style={[styles.badge, { backgroundColor: item.muted ? colors.borderStrong : colors.violet }]}>
                          <Text variant="caption" weight={800} style={{ color: item.muted ? colors.text : colors.textOnDark }} maxFontSizeMultiplier={1.2}>
                            {item.unreadCount > 99 ? '99+' : item.unreadCount}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </PressableScale>
              </Entrance>
            );
          }}
        />
      )}
      <ActionSheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.title}
        actions={
          selected
            ? [
                { key: 'mute', label: selected.muted ? t('social.chat.unmute') : t('social.chat.mute'), icon: selected.muted ? 'notifications' : 'notifications-off', onPress: () => toggleMute(selected) },
              ]
            : []
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], minHeight: 76, paddingVertical: space[2] },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  badge: { minWidth: 22, height: 22, borderRadius: radius.pill, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
