import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { radius, space, type Message } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/Avatar';
import { clockTime } from '../kit/time';

export interface BubbleProps {
  message: Message;
  mine: boolean;
  showName: boolean;
  showAvatar: boolean;
  /** Only the newest of my messages shows the sent tick. */
  showSent: boolean;
  animate: boolean;
  onLongPress: (message: Message) => void;
  onPressSender?: (username: string) => void;
}

export const Bubble = memo(function Bubble({ message, mine, showName, showAvatar, showSent, animate, onLongPress, onPressSender }: BubbleProps) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  if (message.kind === 'system') {
    return (
      <Animated.View entering={animate ? FadeIn.duration(220) : undefined} style={styles.system}>
        <Text variant="caption" tone="secondary" align="center" style={[styles.systemText, { backgroundColor: colors.surfaceSunken }]}>
          {message.body}
        </Text>
      </Animated.View>
    );
  }
  const body = message.deleted ? t('social.chat.deleted') : message.body;
  const time = clockTime(message.createdAt, lang);
  return (
    <Animated.View entering={animate ? FadeIn.duration(220) : undefined} style={[styles.row, mine ? styles.mine : styles.theirs, showAvatar && styles.cluster]}>
      {!mine ? (
        <View style={styles.avatarSlot}>
          {showAvatar && message.sender ? (
            <PressableScale onPress={() => onPressSender?.(message.sender!.username)} accessibilityLabel={message.sender.displayName} style={styles.avatarPress}>
              <Avatar user={message.sender} size={28} />
            </PressableScale>
          ) : null}
        </View>
      ) : null}
      <View style={styles.column}>
        {showName && message.sender ? (
          <Text variant="caption" tone="secondary" weight={700} style={styles.name}>
            {message.sender.displayName}
          </Text>
        ) : null}
        <PressableScale
          kind="card"
          disabled={message.deleted}
          onLongPress={() => onLongPress(message)}
          accessibilityRole="text"
          accessibilityLabel={`${mine ? t('social.chat.you') : (message.sender?.displayName ?? '')}: ${body}. ${time}`}
          accessibilityHint={message.deleted ? undefined : t('social.common.more')}
          style={[
            styles.bubble,
            { backgroundColor: mine ? colors.accent : colors.surfaceRaised },
            mine ? styles.bubbleMine : styles.bubbleTheirs,
            message.deleted ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border } : null,
          ]}>
          <Text variant="body" style={{ color: message.deleted ? colors.textTertiary : mine ? colors.textOnAccent : colors.text, fontStyle: message.deleted ? 'italic' : 'normal' }}>
            {body}
          </Text>
          <Text variant="caption" style={[styles.time, mine && !message.deleted ? [styles.timeMine, { color: colors.textOnAccent }] : { color: colors.textTertiary }]}>
            {time}
          </Text>
        </PressableScale>
        {showSent ? (
          <Animated.View entering={FadeIn.duration(160)} style={styles.status}>
            <Icon name="checkmark" size={14} color={colors.violet} />
            <Text variant="caption" tone="secondary">
              {t('social.chat.sent')}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
});

export function PendingBubble({ body, failed, onRetry, onDiscard }: { body: string; failed: boolean; onRetry: () => void; onDiscard: () => void }) {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <Animated.View entering={FadeIn.duration(160)} style={[styles.row, styles.mine]}>
      <View style={styles.column}>
        <PressableScale
          kind="card"
          disabled={!failed}
          onPress={onRetry}
          onLongPress={onDiscard}
          accessibilityLabel={failed ? `${body}. ${t('social.chat.failed')}` : `${body}. ${t('social.chat.sending')}`}
          style={[styles.bubble, styles.bubbleMine, { backgroundColor: failed ? colors.dangerSoft : colors.accent, opacity: failed ? 1 : 0.7 }]}>
          <Text variant="body" style={{ color: failed ? colors.text : colors.textOnAccent }}>
            {body}
          </Text>
        </PressableScale>
        <View style={styles.status}>
          <Icon name={failed ? 'alert-circle' : 'time-outline'} size={14} color={failed ? colors.danger : colors.textTertiary} />
          <Text variant="caption" tone={failed ? 'danger' : 'secondary'} accessibilityLiveRegion="polite">
            {failed ? t('social.chat.failed') : t('social.chat.sending')}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  system: { alignItems: 'center', paddingVertical: space[2], paddingHorizontal: space[6] },
  systemText: { borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: space[1], overflow: 'hidden' },
  row: { flexDirection: 'row', paddingHorizontal: space[3], paddingVertical: 1, gap: space[2] },
  mine: { justifyContent: 'flex-end' },
  theirs: { justifyContent: 'flex-start' },
  cluster: { paddingBottom: space[2] },
  avatarSlot: { width: 28, justifyContent: 'flex-end' },
  avatarPress: { width: 28, height: 28 },
  column: { maxWidth: '80%' },
  name: { marginLeft: space[3], marginBottom: 2 },
  bubble: { borderRadius: radius.lg, paddingHorizontal: space[3], paddingVertical: space[2], minHeight: 40 },
  bubbleMine: { borderBottomRightRadius: radius.xs, alignSelf: 'flex-end' },
  bubbleTheirs: { borderBottomLeftRadius: radius.xs, alignSelf: 'flex-start' },
  time: { alignSelf: 'flex-end', fontSize: 11, lineHeight: 14 },
  timeMine: { opacity: 0.65 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', paddingTop: 2 },
});
