import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, type CommunityPost } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { EventCard } from '@/cards/EventCard';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { IconButton } from '@/ui/IconButton';
import { go, paths } from '../kit/nav';
import { timeAgo } from '../kit/time';

export const PostCard = memo(function PostCard({ post, pending, onMenu }: { post: CommunityPost; pending?: boolean; onMenu: (post: CommunityPost) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const ratio = post.image ? Math.min(16 / 9, Math.max(3 / 4, post.image.width / Math.max(1, post.image.height))) : 1;
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceRaised }, pending && styles.pending]} testID={`post-${post.id}`}>
      <View style={styles.head}>
        <PressableScale onPress={() => go(paths.user(post.author.username))} accessibilityLabel={post.author.displayName} style={styles.author}>
          <Avatar user={post.author} size={40} />
          <View style={styles.flex}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {post.author.displayName}
            </Text>
            <Text variant="caption" tone="secondary">
              {pending ? t('social.chat.sending') : timeAgo(post.createdAt, lang)}
            </Text>
          </View>
        </PressableScale>
        {post.pinned ? <Badge tone="violet" icon="pin" label={t('social.community.pinned')} /> : null}
        {!pending ? <IconButton icon="ellipsis-horizontal" label={t('social.common.more')} onPress={() => onMenu(post)} /> : null}
      </View>
      {post.body ? <Text variant="body">{post.body}</Text> : null}
      {post.image ? <Img image={post.image} style={[styles.image, { aspectRatio: ratio }]} /> : null}
      {post.event ? (
        <View style={[styles.event, { backgroundColor: colors.surface }]}>
          <EventCard event={post.event} variant="compact" onPress={() => go(paths.event(post.event!.citySlug, post.event!.slug))} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: space[3], gap: space[2], elevation: 1, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  pending: { opacity: 0.6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 44 },
  flex: { flex: 1 },
  image: { borderRadius: radius.md, width: '100%' },
  event: { borderRadius: radius.md, padding: space[2] },
});
