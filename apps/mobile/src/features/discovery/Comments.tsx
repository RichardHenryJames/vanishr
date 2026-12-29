import { useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { radius, space, type Comment, type Page, type UserSummary } from '@irl/shared';
import { api } from '@/api/client';
import { errorMessage } from '@/api/queryClient';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFor } from '@/theme/fonts';
import { useT, tNow } from '@/i18n/useT';
import { requireSignIn } from '@/auth/gate';
import { useSession } from '@/auth/session';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Skeleton } from '@/ui/Skeleton';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { ReportSheet, type ReportTarget } from '@/features/social/kit/ReportSheet';
import { timeAgo } from '@/features/social/kit/time';
import { openUser } from './nav';

type Pages = InfiniteData<Page<Comment>, string | undefined>;

/** Event comments, newest first, with one level of replies. Posting is optimistic. */
export function Comments({ eventId, count }: { eventId: string; count: number }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const session = useSession();
  const client = useQueryClient();
  const key = ['comments', eventId, session.user?.id ?? ''];
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [focused, setFocused] = useState(false);

  const comments = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api.events.comments(eventId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const edit = (change: (items: Comment[], page: number) => Comment[]) =>
    client.setQueryData<Pages>(key, (data) => (data ? { ...data, pages: data.pages.map((p, i) => ({ ...p, items: change(p.items, i) })) } : data));

  const post = useMutation({
    mutationFn: (draft: { text: string; parent: Comment | null; temp: string; user: UserSummary }) => api.events.addComment(eventId, draft.text, draft.parent?.id),
    onMutate: ({ text, parent, temp, user }) => {
      const optimistic: Comment = { id: temp, user, body: text, createdAt: new Date().toISOString(), parentId: parent ? (parent.parentId ?? parent.id) : null, canDelete: false };
      edit((items, page) => (page === 0 ? [optimistic, ...items] : items));
      setBody('');
      setReplyTo(null);
    },
    onSuccess: (saved, { temp }) => {
      haptics.success();
      edit((items) => items.map((c) => (c.id === temp ? saved : c)));
    },
    onError: (error, { text, parent, temp }) => {
      edit((items) => items.filter((c) => c.id !== temp));
      setBody(text);
      setReplyTo(parent);
      haptics.error();
      showToast({ message: errorMessage(error, tNow('discovery.comments.failed')), icon: 'alert-circle' });
    },
  });

  const remove = useMutation({
    mutationFn: (comment: Comment) => api.events.removeComment(eventId, comment.id),
    onSuccess: (_void, comment) => edit((items) => items.filter((c) => c.id !== comment.id && c.parentId !== comment.id)),
    onError: () => showToast({ message: tNow('errors.saveFailed'), icon: 'alert-circle' }),
  });

  const all = comments.data?.pages.flatMap((p) => p.items) ?? [];
  const ids = new Set(all.map((c) => c.id));
  const top = all.filter((c) => !c.parentId || !ids.has(c.parentId));
  const replies = (id: string) => all.filter((c) => c.parentId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const total = Math.max(count, all.length);

  const send = () => {
    const text = body.trim();
    if (!text || !session.user) return;
    post.mutate({ text, parent: replyTo, temp: `temp-${Date.now()}`, user: session.user });
  };

  const row = (comment: Comment, reply: boolean) => (
    <Animated.View key={comment.id} entering={FadeInDown.duration(220)} layout={LinearTransition.duration(200)} style={[styles.comment, reply && styles.reply]}>
      <PressableScale onPress={() => openUser(comment.user.username)} accessibilityLabel={comment.user.displayName} style={styles.avatar}>
        <Avatar user={comment.user} size={reply ? 28 : 36} />
      </PressableScale>
      <View style={styles.flex}>
        <Text variant="meta" numberOfLines={1}>
          {comment.user.displayName}
          <Text variant="caption" tone="tertiary">
            {'  '}
            {comment.id.startsWith('temp-') ? t('common.loading') : timeAgo(comment.createdAt, lang)}
          </Text>
        </Text>
        <Text variant="body" selectable>
          {comment.body}
        </Text>
        {!comment.id.startsWith('temp-') ? (
          <View style={styles.actions}>
            <Action label={t('discovery.comments.reply')} onPress={() => requireSignIn('generic', () => setReplyTo(comment))} />
            {comment.canDelete ? <Action label={t('discovery.comments.delete')} onPress={() => setDeleting(comment)} /> : null}
            {session.user && session.user.id !== comment.user.id ? (
              <Action
                label={t('discovery.comments.report')}
                onPress={() => setReport({ type: 'comment', id: comment.id, blockUser: { id: comment.user.id, name: comment.user.displayName } })}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text variant="section" accessibilityRole="header" style={styles.flex}>
          {t('discovery.comments.title')}
        </Text>
        {total > 0 ? (
          <Text variant="meta" tone="secondary">
            {tp('discovery.comments.count', total)}
          </Text>
        ) : null}
      </View>

      {session.status === 'signedIn' && session.user ? (
        <View>
          {replyTo ? (
            <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.replying}>
              <Text variant="caption" tone="secondary" style={styles.flex} numberOfLines={1}>
                {t('discovery.comments.replyingTo', { name: replyTo.user.displayName })}
              </Text>
              <PressableScale onPress={() => setReplyTo(null)} accessibilityLabel={t('discovery.comments.cancelReply')} style={styles.cancelReply}>
                <Icon name="close" size={16} />
              </PressableScale>
            </Animated.View>
          ) : null}
          <View style={[styles.composer, { backgroundColor: colors.surfaceRaised, borderColor: focused ? colors.violet : colors.border }]}>
            <TextInput
              testID="comment-input"
              value={body}
              onChangeText={setBody}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              multiline
              maxLength={1000}
              placeholder={t('discovery.comments.placeholder')}
              placeholderTextColor={colors.textTertiary}
              cursorColor={colors.violet}
              selectionColor={colors.violet}
              accessibilityLabel={t('discovery.comments.placeholder')}
              maxFontSizeMultiplier={1.4}
              style={[styles.input, { color: colors.text, fontFamily: fontFor(lang, 500) }]}
            />
            <PressableScale
              testID="comment-send"
              haptic="toggle"
              disabled={!body.trim() || post.isPending}
              onPress={send}
              accessibilityLabel={t('discovery.comments.send')}
              style={[styles.send, { backgroundColor: colors.accent }]}>
              {post.isPending ? <ActivityIndicator color={colors.textOnAccent} /> : <Icon name="arrow-up" size={20} color={colors.textOnAccent} />}
            </PressableScale>
          </View>
        </View>
      ) : (
        <Button size="md" variant="secondary" icon="chatbubble-outline" label={t('discovery.comments.signIn')} onPress={() => requireSignIn('generic', () => undefined)} />
      )}

      {comments.isPending && !comments.isPaused ? (
        <View style={styles.skeleton}>
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : comments.isError || comments.isPaused ? (
        <PressableScale onPress={() => void comments.refetch()} accessibilityLabel={`${t('discovery.comments.errorTitle')}. ${t('common.retry')}`} style={styles.more}>
          <Text variant="secondary" tone="secondary">
            {t('discovery.comments.errorTitle')} · <Text variant="secondary" tone="violet">{t('common.retry')}</Text>
          </Text>
        </PressableScale>
      ) : all.length === 0 ? (
        <Text variant="secondary" tone="secondary">
          {t('discovery.comments.empty')}
        </Text>
      ) : (
        top.map((comment) => (
          <View key={comment.id}>
            {row(comment, false)}
            {replies(comment.id).map((r) => row(r, true))}
          </View>
        ))
      )}
      {comments.hasNextPage ? (
        <PressableScale haptic="tick" onPress={() => void comments.fetchNextPage()} accessibilityLabel={t('discovery.comments.loadMore')} style={styles.more}>
          {comments.isFetchingNextPage ? (
            <ActivityIndicator color={colors.violet} />
          ) : (
            <Text variant="meta" tone="violet">
              {t('discovery.comments.loadMore')}
            </Text>
          )}
        </PressableScale>
      ) : null}

      <Dialog
        visible={deleting !== null}
        title={t('discovery.comments.deleteTitle')}
        body={t('discovery.comments.deleteBody')}
        onClose={() => setDeleting(null)}
        actions={[
          {
            label: t('discovery.comments.delete'),
            variant: 'danger',
            onPress: () => {
              if (deleting) remove.mutate(deleting);
              setDeleting(null);
            },
          },
          { label: t('common.cancel'), variant: 'ghost', onPress: () => setDeleting(null) },
        ]}
      />
      <ReportSheet
        target={report}
        onClose={() => setReport(null)}
        onBlock={(user) => void api.users.block(user.id).then(() => client.invalidateQueries({ queryKey: key })).catch(() => undefined)}
      />
    </View>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale haptic="tick" onPress={onPress} accessibilityLabel={label} style={styles.action}>
      <Text variant="caption" weight={800} tone="secondary">
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[3] },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  comment: { flexDirection: 'row', gap: space[2], paddingTop: space[2] },
  reply: { marginLeft: 44 },
  avatar: { minWidth: 44, minHeight: 44, alignItems: 'center' },
  actions: { flexDirection: 'row', gap: space[3], marginVertical: -space[1] },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  replying: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingLeft: space[2] },
  cancelReply: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2], borderWidth: 1.5, borderRadius: radius.lg, paddingLeft: space[3], paddingVertical: 4, paddingRight: 4 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, fontSize: 16, paddingVertical: space[2] },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  skeleton: { gap: space[2] },
  more: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
