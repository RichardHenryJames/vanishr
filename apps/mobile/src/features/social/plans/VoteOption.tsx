import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, ZoomIn } from 'react-native-reanimated';
import { radius, space, type PlanOption } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useShownImage, useVenueTypeName } from '@/api/meta';
import { PressableScale } from '@/motion/PressableScale';
import { BurstButton } from '@/motion/BurstButton';
import { CountTicker } from '@/motion/CountTicker';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Badge } from '@/ui/Badge';
import { cardWhen } from '@/util/dates';

export function OptionThumb({ option, size = 56 }: { option: PlanOption; size?: number }) {
  const { colors } = useTheme();
  const shown = useShownImage();
  const cover = shown(option.event?.cover) ?? shown(option.venue?.cover);
  return (
    <View style={[styles.thumb, { width: size, height: size, backgroundColor: colors.violetSoft }]}>
      {cover ? (
        <Img image={cover} size="sm" style={StyleSheet.absoluteFill} />
      ) : option.venue ? (
        <PlaceArt seed={option.venue.id} venueType={option.venue.venueType} style={StyleSheet.absoluteFill} />
      ) : option.event ? (
        <PlaceArt seed={option.event.id} categoryId={option.event.category.id} style={StyleSheet.absoluteFill} />
      ) : (
        <Icon name="bulb" size={24} color={colors.violet} />
      )}
    </View>
  );
}

export function useOptionSubtitle() {
  const { lang } = useT();
  const typeName = useVenueTypeName();
  return (option: PlanOption): string => {
    if (option.event) return [cardWhen(option.event, lang), option.event.venue?.name ?? option.event.locationName].filter(Boolean).join(' · ');
    if (option.venue) return [typeName(option.venue.venueType), option.venue.locality].filter(Boolean).join(' · ');
    return option.note ?? '';
  };
}

function Bar({ ratio, leading }: { ratio: number; leading: boolean }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.set(reduced ? ratio : withSpring(ratio, spring.gentle));
  }, [ratio, reduced, fill]);
  const style = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, fill.value)) * 100}%` }));
  return (
    <View style={[styles.track, { backgroundColor: colors.surfaceSunken }]}>
      <Animated.View style={[styles.fill, { backgroundColor: leading ? colors.accent : colors.violet }, style]} />
    </View>
  );
}

export interface VoteOptionProps {
  option: PlanOption;
  /** People who can vote; the bar shows the share of them who approve this option. */
  voters: number;
  leading: boolean;
  chosen: boolean;
  canVote: boolean;
  onToggle: () => void;
  onOpen?: () => void;
  onRemove?: () => void;
  testID?: string;
}

/** One option of an approval vote: bar springs with the count, voters' avatars pop in, the check toggles with a burst. */
export const VoteOption = memo(function VoteOption({ option, voters, leading, chosen, canVote, onToggle, onOpen, onRemove, testID }: VoteOptionProps) {
  const { colors } = useTheme();
  const { t, tp } = useT();
  const subtitle = useOptionSubtitle()(option);
  const shown = option.voters.slice(0, 6);
  const extra = option.votes - shown.length;
  return (
    <Animated.View
      layout={LinearTransition.springify().damping(20).stiffness(170)}
      entering={FadeIn.duration(220)}
      style={[styles.card, { backgroundColor: colors.surfaceRaised, borderColor: chosen ? colors.accent : option.votedByMe ? colors.violet : 'transparent' }]}>
      <View style={styles.top}>
        <PressableScale testID={testID} kind="card" disabled={!onOpen} onPress={onOpen} accessibilityLabel={[option.title, subtitle].filter(Boolean).join(', ')} style={styles.info}>
          <OptionThumb option={option} />
          <View style={styles.flex}>
            {chosen ? <Badge tone="accent" icon="trophy" label={t('social.plan.winner')} style={styles.winner} /> : null}
            <Text variant="bodyStrong" numberOfLines={3}>
              {option.title}
            </Text>
            {subtitle ? (
              <Text variant="caption" tone="secondary" numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </PressableScale>
        {canVote ? (
          <BurstButton
            testID={testID ? `${testID}-vote` : undefined}
            active={option.votedByMe}
            onPress={onToggle}
            icon="ellipse-outline"
            activeIcon="checkmark-circle"
            size={32}
            label={`${t('social.plan.imIn')}: ${option.title}`}
            activeLabel={`${t('social.plan.voted')}: ${option.title}`}
            color={colors.borderStrong}
            activeColor={colors.violet}
          />
        ) : null}
        {onRemove ? <IconButton icon="trash-outline" size={18} color={colors.textTertiary} label={`${t('social.plan.removeOption')}: ${option.title}`} onPress={onRemove} /> : null}
      </View>
      <Bar ratio={voters > 0 ? option.votes / voters : 0} leading={leading || chosen} />
      <View style={styles.bottom}>
        <View style={styles.faces} accessible accessibilityLabel={shown.map((u) => u.displayName).join(', ')}>
          {shown.map((u, i) => (
            <Animated.View key={u.id} entering={ZoomIn.springify().damping(11).stiffness(200)} layout={LinearTransition.springify()} style={[styles.face, i > 0 && styles.overlap, { borderColor: colors.surfaceRaised }]}>
              <Avatar user={u} size={24} />
            </Animated.View>
          ))}
          {extra > 0 && shown.length ? (
            <Text variant="caption" tone="secondary" style={styles.extra}>
              +{extra}
            </Text>
          ) : null}
        </View>
        <View style={styles.count} accessible accessibilityLabel={tp('social.plan.votes', option.votes)} accessibilityLiveRegion="polite">
          <CountTicker count={option.votes} variant="meta" />
          <Text variant="meta" tone="secondary">
            {tp('social.plan.voteWord', option.votes)}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 2, padding: space[3], gap: space[2], elevation: 1, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  top: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  thumb: { borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  winner: { marginBottom: 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { borderRadius: 16, borderWidth: 2 },
  overlap: { marginLeft: -8 },
  extra: { marginLeft: 6 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
