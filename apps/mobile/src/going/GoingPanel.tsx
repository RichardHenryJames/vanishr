import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition, useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { radius, space, type GoingDay, type UserSummary, type Visibility3 } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { CountTicker } from '@/motion/CountTicker';
import { useReducedMotionPref } from '@/motion/useMotion';
import { dateParts, upcomingDates } from '@/util/dates';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/EmptyState';
import { UserRow } from '@/cards/cards';
import { DateStrip } from './DateStrip';
import { VisibilitySheet, VISIBILITY_ICONS } from './VisibilitySheet';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_LENGTH = 30;

/** A tick that draws itself. */
function DrawnCheck({ color }: { color: string }) {
  const reduced = useReducedMotionPref();
  const offset = useSharedValue(reduced ? 0 : CHECK_LENGTH);
  useEffect(() => {
    offset.value = withDelay(80, withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) }));
  }, [offset]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: offset.value }));
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <AnimatedPath d="M4 12.5l5 5L20 6.5" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={CHECK_LENGTH} animatedProps={props} />
    </Svg>
  );
}

export interface GoingPanelProps {
  days: GoingDay[] | undefined;
  timezone: string;
  defaultVisibility: Visibility3;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  onSet: (date: string, visibility: Visibility3) => void;
  onClear: (date: string) => void;
  onMakePlan: (date: string) => void;
  onOpenUser?: (user: UserSummary) => void;
  now?: Date;
  /** Date to open on (YYYY-MM-DD), for example from a "your plans" card. */
  initialDate?: string;
}

/** "I'm going": pick a day, see who else is going (friends first, lime ring), confirm, and turn it into a plan. */
export function GoingPanel({ days, timezone, defaultVisibility, loading, error, onRetry, onSet, onClear, onMakePlan, onOpenUser, now, initialDate }: GoingPanelProps) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const today = upcomingDates(1, timezone, now)[0]!;
  const [selected, setSelected] = useState(initialDate && initialDate >= today ? initialDate : today);
  const [chosen, setChosen] = useState<{ date: string; visibility: Visibility3 } | null>(null);
  const [sheet, setSheet] = useState(false);

  const day = days?.find((d) => d.date === selected) ?? days?.[0];
  const mine = day?.mine ?? null;
  // A choice made for this day wins; otherwise the saved entry, then the person's default.
  const visibility = (chosen && chosen.date === day?.date ? chosen.visibility : mine?.visibility) ?? defaultVisibility;

  if (error) return <ErrorState title={t('entity.errorTitle')} onRetry={() => onRetry?.()} />;
  if (loading || !days || !day) {
    return (
      <View style={styles.loading}>
        <Skeleton height={92} />
        <Skeleton height={52} />
        <Skeleton height={20} width="60%" />
      </View>
    );
  }

  const friends = day.friends;
  const others = day.people.filter((p) => !friends.some((f) => f.id === p.id));
  const listed = friends.length + others.length;
  // Counted but not named: they share only with followers or nobody.
  const hidden = day.count - listed - (mine ? 1 : 0);
  const parts = dateParts(day.date, lang);

  return (
    <View style={styles.panel}>
      <View style={styles.heading}>
        <Text variant="section" accessibilityRole="header" style={styles.flex}>
          {t('going.title')}
        </Text>
        <CountTicker count={day.count} variant="section" tone="violet" />
      </View>
      <DateStrip days={days} selected={day.date} today={today} onSelect={setSelected} />

      <Animated.View layout={LinearTransition.springify().damping(22).stiffness(160)} style={styles.body}>
        {mine ? (
          <Animated.View entering={FadeIn.duration(220)} style={[styles.confirmed, { backgroundColor: colors.accent }]} accessibilityLiveRegion="polite">
            <DrawnCheck color={colors.textOnAccent} />
            <View style={styles.flex}>
              <Text variant="bodyStrong" tone="onAccent">
                {t('going.youreGoing')}
              </Text>
              <Text variant="caption" tone="onAccent">
                {t('going.onDate', { date: parts.long })}
              </Text>
            </View>
            <PressableScale testID="going-cancel" haptic="toggle" onPress={() => onClear(day.date)} accessibilityLabel={t('going.cancelGoing')} style={styles.cancel}>
              <Text variant="meta" tone="onAccent" style={styles.underline}>
                {t('common.remove')}
              </Text>
            </PressableScale>
          </Animated.View>
        ) : (
          <Button testID="going-confirm" label={t('going.imGoing')} icon="walk" onPress={() => onSet(day.date, visibility)} />
        )}

        <PressableScale
          testID="going-visibility"
          onPress={() => setSheet(true)}
          accessibilityLabel={t('going.visibilityLabel', { who: t(`visibility.${visibility}`) })}
          style={styles.visibility}>
          <Icon name={VISIBILITY_ICONS[visibility]} size={16} color={colors.textSecondary} />
          <Text variant="meta" tone="secondary">
            {t('going.visibilityLabel', { who: t(`visibility.${visibility}`) })}
          </Text>
          <Icon name="chevron-down" size={14} color={colors.textSecondary} />
        </PressableScale>

        {/* A plan can start before anyone has said they are going. */}
        <Button testID="going-plan" label={t('going.makePlan')} variant="secondary" icon="people-circle-outline" onPress={() => onMakePlan(day.date)} />

        {listed === 0 && hidden <= 0 ? (
          <Text tone="secondary" variant="secondary" align="center" style={styles.nobody}>
            {day.count === 0 ? t('going.nobody') : tp('going.count', day.count)}
          </Text>
        ) : (
          <Animated.View key={day.date} entering={FadeIn.duration(220)}>
            {friends.length > 0 ? (
              <Text variant="meta" tone="violet" style={styles.group}>
                {tp('going.friendsGoing', friends.length)}
              </Text>
            ) : null}
            {friends.map((u) => (
              <UserRow key={u.id} user={u} ring onPress={onOpenUser ? () => onOpenUser(u) : undefined} />
            ))}
            {others.map((u) => (
              <UserRow key={u.id} user={u} onPress={onOpenUser ? () => onOpenUser(u) : undefined} />
            ))}
            {hidden > 0 ? (
              <Text variant="caption" tone="tertiary" align="center" style={styles.nobody}>
                {t('discovery.event.privateNote')}
              </Text>
            ) : null}
          </Animated.View>
        )}
      </Animated.View>

      <VisibilitySheet
        visible={sheet}
        value={visibility}
        onClose={() => setSheet(false)}
        onChange={(v) => {
          setChosen({ date: day.date, visibility: v });
          if (mine) onSet(day.date, v);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  loading: { padding: space[4], gap: space[3] },
  heading: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4] },
  flex: { flex: 1 },
  body: { paddingHorizontal: space[4], gap: space[3] },
  confirmed: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[3], minHeight: 60 },
  cancel: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  visibility: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  nobody: { paddingVertical: space[3] },
  group: { marginBottom: space[1] },
});
