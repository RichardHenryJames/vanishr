import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { PressableScale } from '@/motion/PressableScale';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/IconButton';
import { addDays } from './time';

/** Month grid of selectable local dates between `min` and `max` (YYYY-MM-DD). Every cell is at least 44 px tall. */
export function DateCalendar({ value, min, max, onSelect }: { value: string | null; min: string; max: string; onSelect: (date: string) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const [month, setMonth] = useState((value ?? min).slice(0, 7));

  const { cells, title, weekdays } = useMemo(() => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const first = new Date(Date.UTC(y, m - 1, 1, 12));
    const days = new Date(Date.UTC(y, m, 0, 12)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7;
    const list: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= days; d++) list.push(`${month}-${String(d).padStart(2, '0')}`);
    const fmt = new Intl.DateTimeFormat(localeTag(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' });
    // 2024-01-01 was a Monday.
    const wd = new Intl.DateTimeFormat(localeTag(lang), { weekday: 'narrow', timeZone: 'UTC' });
    return { cells: list, title: fmt.format(first), weekdays: Array.from({ length: 7 }, (_, i) => wd.format(new Date(Date.UTC(2024, 0, 1 + i, 12)))) };
  }, [month, lang]);

  const shift = (by: number) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    setMonth(new Date(Date.UTC(y, m - 1 + by, 1, 12)).toISOString().slice(0, 7));
  };
  const canBack = month > min.slice(0, 7);
  const canForward = month < max.slice(0, 7);
  const long = new Intl.DateTimeFormat(localeTag(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

  return (
    <View>
      <View style={styles.header}>
        <IconButton icon="chevron-back" label={t('discovery.calendar.previous')} onPress={() => canBack && shift(-1)} style={!canBack ? styles.faded : undefined} />
        <Text variant="bodyStrong" accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title} align="center">
          {title}
        </Text>
        <IconButton icon="chevron-forward" label={t('discovery.calendar.next')} onPress={() => canForward && shift(1)} style={!canForward ? styles.faded : undefined} />
      </View>
      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {weekdays.map((w, i) => (
          <Text key={i} variant="caption" tone="tertiary" align="center" style={styles.cell}>
            {w}
          </Text>
        ))}
      </View>
      <Animated.View key={month} entering={FadeIn.duration(180)} style={styles.grid}>
        {cells.map((date, i) => {
          if (!date) return <View key={`blank-${i}`} style={styles.cell} />;
          const disabled = date < min || date > max;
          const selected = date === value;
          const isToday = date === min;
          return (
            <View key={date} style={styles.cell}>
              <PressableScale
                haptic="selection"
                disabled={disabled}
                onPress={() => onSelect(date)}
                accessibilityLabel={`${long.format(new Date(`${date}T12:00:00Z`))}${selected ? `, ${t('discovery.calendar.selected')}` : ''}`}
                accessibilityState={{ selected, disabled }}
                style={[styles.day, selected ? { backgroundColor: colors.accent } : isToday ? { borderColor: colors.violet, borderWidth: 1.5 } : null]}>
                <Text variant="secondary" weight={selected ? 800 : 600} maxFontSizeMultiplier={1.4} style={{ color: selected ? colors.textOnAccent : colors.text }}>
                  {Number(date.slice(8))}
                </Text>
              </PressableScale>
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
}

/** Today and the next `days` days, the range the API accepts. */
export function calendarBounds(today: string, days = 60): { min: string; max: string } {
  return { min: today, max: addDays(today, days) };
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  faded: { opacity: 0.3 },
  week: { flexDirection: 'row' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', minHeight: 24 },
  day: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginVertical: space[0] },
});
