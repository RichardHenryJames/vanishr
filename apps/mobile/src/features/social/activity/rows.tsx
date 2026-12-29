import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, type AppNotification, type Invitation, type NotificationType } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { timeAgo } from '../kit/time';

const ICONS: Record<NotificationType, IconName> = {
  follow: 'person-add', follow_request: 'person-add', invitation: 'mail-open', plan_update: 'people', plan_vote: 'stats-chart', plan_finalized: 'trophy',
  plan_cancelled: 'close-circle', event_reminder: 'alarm', event_changed: 'create', event_cancelled: 'close-circle', event_approved: 'checkmark-circle',
  event_rejected: 'alert-circle', community_update: 'planet', community_join_request: 'person-add', organizer_announcement: 'megaphone',
  organizer_verified: 'checkmark-circle', organizer_rejected: 'alert-circle', message: 'chatbubble', moderation: 'shield', system: 'information-circle',
  going_friend: 'walk', going_match: 'sparkles',
};

export const NotificationRow = memo(function NotificationRow({ item, onPress }: { item: AppNotification; onPress: (item: AppNotification) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const unread = !item.readAt;
  const when = timeAgo(item.createdAt, lang);
  const warn = item.type === 'plan_cancelled' || item.type === 'event_cancelled' || item.type === 'event_rejected' || item.type === 'organizer_rejected' || item.type === 'moderation';
  return (
    <PressableScale
      testID={`notification-${item.id}`}
      kind="card"
      onPress={() => onPress(item)}
      accessibilityLabel={[unread ? t('social.activity.unread') : '', item.title, item.body ?? '', when].filter(Boolean).join(', ')}
      style={[styles.row, unread ? { backgroundColor: colors.accentSoft } : null]}>
      <View>
        {item.actor ? (
          <Avatar user={item.actor} size={46} />
        ) : (
          <View style={[styles.iconCircle, { backgroundColor: warn ? colors.dangerSoft : colors.violetSoft }]}>
            <Icon name={ICONS[item.type] ?? 'notifications'} size={22} color={warn ? colors.danger : colors.text} />
          </View>
        )}
        {item.actor ? (
          <View style={[styles.typeBadge, { backgroundColor: warn ? colors.danger : colors.violet, borderColor: colors.background }]}>
            <Icon name={ICONS[item.type] ?? 'notifications'} size={11} color={colors.textOnDark} />
          </View>
        ) : null}
      </View>
      <View style={styles.flex}>
        <Text variant="secondary" weight={unread ? 700 : 500} numberOfLines={3}>
          {item.title}
        </Text>
        {item.body ? (
          <Text variant="caption" tone="secondary" numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
        <Text variant="caption" tone={unread ? 'violet' : 'tertiary'}>
          {when}
        </Text>
      </View>
      {unread ? <View style={[styles.dot, { backgroundColor: colors.violet }]} /> : null}
    </PressableScale>
  );
});

export function InvitationCard({ invitation, busy, onAnswer, onOpen }: { invitation: Invitation; busy: boolean; onAnswer: (accept: boolean) => void; onOpen: () => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const target = invitation.plan?.title ?? invitation.event?.title ?? invitation.community?.name ?? '';
  const headline = t(`social.activity.${invitation.kind}Invite`, { name: invitation.inviter.displayName });
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]} testID={`invitation-${invitation.id}`}>
      <PressableScale kind="card" onPress={onOpen} accessibilityLabel={`${headline}: ${target}`} style={styles.cardTop}>
        <Avatar user={invitation.inviter} size={44} />
        <View style={styles.flex}>
          <Text variant="caption" tone="secondary" numberOfLines={2}>
            {headline} · {timeAgo(invitation.createdAt, lang)}
          </Text>
          <Text variant="bodyStrong" numberOfLines={2}>
            {target}
          </Text>
          {invitation.message ? (
            <Text variant="secondary" tone="secondary" numberOfLines={3}>
              “{invitation.message}”
            </Text>
          ) : null}
        </View>
      </PressableScale>
      <View style={styles.actions}>
        <Button testID="invitation-accept" size="md" label={t('social.activity.accept')} onPress={() => onAnswer(true)} loading={busy} style={styles.flex} />
        <Button size="md" variant="secondary" label={t('social.activity.decline')} onPress={() => onAnswer(false)} disabled={busy} style={styles.flex} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: 68 },
  iconCircle: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  typeBadge: { position: 'absolute', right: -4, bottom: -2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  card: { borderRadius: radius.card, padding: space[3], gap: space[3], elevation: 2, shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  cardTop: { flexDirection: 'row', gap: space[3] },
  actions: { flexDirection: 'row', gap: space[2] },
});
