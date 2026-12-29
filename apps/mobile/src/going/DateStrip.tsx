import { useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { radius, space, type GoingDay } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { dateParts, isWeekend } from '@/util/dates';
import { Text } from '@/ui/Text';
import { AvatarStack } from '@/ui/Avatar';

const CHIP = 68;
const GAP = space[2];

/** Snapping strip of dates. Today is labelled, weekends are tinted and each day shows who is going. */
export function DateStrip({ days, selected, onSelect, today }: { days: GoingDay[]; selected: string; onSelect: (date: string) => void; today: string }) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const offsetFor = (index: number) => Math.max(0, index - 1) * (CHIP + GAP);

  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={CHIP + GAP}
      decelerationRate="fast"
      contentContainerStyle={styles.row}
      onContentSizeChange={() => {
        if (placed.current) return;
        placed.current = true;
        const index = days.findIndex((d) => d.date === selected);
        if (index > 1) scroll.current?.scrollTo({ x: offsetFor(index), animated: false });
      }}
      accessibilityLabel={t('going.pickDate')}>
      {days.map((day, index) => {
        const parts = dateParts(day.date, lang);
        const isSelected = day.date === selected;
        const isToday = day.date === today;
        const mine = day.mine !== null;
        const background = isSelected ? colors.accent : isWeekend(day.date) ? colors.violetSoft : colors.surfaceRaised;
        const foreground = isSelected ? colors.textOnAccent : colors.text;
        const people = [...day.friends, ...day.people];
        return (
          <PressableScale
            key={day.date}
            testID={`date-${index}`}
            haptic="selection"
            onPress={() => {
              onSelect(day.date);
              scroll.current?.scrollTo({ x: offsetFor(index), animated: true });
            }}
            accessibilityLabel={`${parts.long}, ${tp('going.count', day.count)}${mine ? `, ${t('going.youreGoing')}` : ''}`}
            accessibilityState={{ selected: isSelected }}
            style={[styles.chip, { backgroundColor: background, borderColor: mine ? colors.violet : 'transparent' }]}>
            <Text variant="caption" weight={700} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: foreground }}>
              {isToday ? t('common.today') : parts.weekday}
            </Text>
            <Text variant="section" maxFontSizeMultiplier={1.2} style={{ color: foreground }}>
              {parts.day}
            </Text>
            <View style={styles.people}>
              {day.count > 0 ? (
                <Animated.View entering={ZoomIn.delay(Math.min(index, 8) * 40).springify().damping(12)} style={styles.countWrap}>
                  {people.length > 0 ? <AvatarStack users={people} total={people.length} size={14} max={2} /> : null}
                  <Text variant="caption" weight={800} maxFontSizeMultiplier={1.2} style={{ color: foreground }}>
                    {day.count}
                  </Text>
                </Animated.View>
              ) : (
                <View style={[styles.dot, { backgroundColor: isSelected ? colors.textOnAccent : colors.borderStrong }]} />
              )}
            </View>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space[4], gap: GAP, paddingVertical: space[1] },
  chip: { width: CHIP, minHeight: 92, borderRadius: radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingVertical: space[2] },
  people: { height: 22, justifyContent: 'center', alignItems: 'center' },
  countWrap: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
