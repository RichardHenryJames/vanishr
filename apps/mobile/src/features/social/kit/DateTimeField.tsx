import { useRef, useState } from 'react';
import { FlatList, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { PressableScale } from '@/motion/PressableScale';
import { Sheet } from '@/ui/Sheet';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/IconButton';
import { haptics } from '@/util/haptics';
import { eventWhen } from '@/util/dates';
import { PickerRow } from './form';
import { addDays, dayNumber, fromWall, toWall, type Wall } from './zoned';

const ROW = 44;

function Wheel({ values, value, format, onChange, label }: { values: number[]; value: number; format: (v: number) => string; onChange: (v: number) => void; label: string }) {
  const { colors } = useTheme();
  const list = useRef<FlatList<number>>(null);
  const index = Math.max(0, values.indexOf(value));
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = values[Math.round(e.nativeEvent.contentOffset.y / ROW)];
    if (next !== undefined && next !== value) {
      haptics.selection();
      onChange(next);
    }
  };
  return (
    <View style={styles.wheel} accessibilityLabel={label} accessibilityRole="adjustable" accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const step = e.nativeEvent.actionName === 'increment' ? 1 : -1;
        const next = values[(index + step + values.length) % values.length]!;
        onChange(next);
        list.current?.scrollToOffset({ offset: values.indexOf(next) * ROW, animated: true });
      }}>
      <View pointerEvents="none" style={[styles.highlight, { backgroundColor: colors.accentSoft }]} />
      <FlatList
        ref={list}
        data={values}
        keyExtractor={(v) => String(v)}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        nestedScrollEnabled
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
        contentContainerStyle={{ paddingVertical: ROW }}
        onMomentumScrollEnd={settle}
        onScrollEndDrag={settle}
        renderItem={({ item }) => (
          <PressableScale
            onPress={() => {
              onChange(item);
              list.current?.scrollToOffset({ offset: values.indexOf(item) * ROW, animated: true });
            }}
            accessibilityLabel={format(item)}
            style={styles.wheelItem}>
            <Text variant={item === value ? 'section' : 'body'} tone={item === value ? 'primary' : 'tertiary'} maxFontSizeMultiplier={1.2}>
              {format(item)}
            </Text>
          </PressableScale>
        )}
      />
    </View>
  );
}

function Calendar({ value, min, max, onChange }: { value: Wall; min: Wall; max: Wall; onChange: (w: Wall) => void }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const [month, setMonth] = useState({ y: value.y, m: value.m });
  const first = new Date(Date.UTC(month.y, month.m - 1, 1));
  const lead = first.getUTCDay();
  const length = new Date(Date.UTC(month.y, month.m, 0)).getUTCDate();
  const title = new Intl.DateTimeFormat(localeTag(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(localeTag(lang), { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + i))));
  const shift = (delta: number) => {
    const at = new Date(Date.UTC(month.y, month.m - 1 + delta, 1));
    setMonth({ y: at.getUTCFullYear(), m: at.getUTCMonth() + 1 });
  };
  const canBack = month.y * 12 + month.m > min.y * 12 + min.m;
  const canForward = month.y * 12 + month.m < max.y * 12 + max.m;
  return (
    <View>
      <View style={styles.month}>
        <View style={canBack ? null : styles.hidden}>
          <IconButton icon="chevron-back" label={t('social.datetime.prevMonth')} onPress={() => canBack && shift(-1)} />
        </View>
        <Text variant="bodyStrong" style={styles.monthTitle} accessibilityLiveRegion="polite">
          {title}
        </Text>
        <View style={canForward ? null : styles.hidden}>
          <IconButton icon="chevron-forward" label={t('social.datetime.nextMonth')} onPress={() => canForward && shift(1)} />
        </View>
      </View>
      <View style={styles.week}>
        {weekdays.map((d, i) => (
          <Text key={i} variant="caption" tone="tertiary" align="center" style={styles.cell}>
            {d}
          </Text>
        ))}
      </View>
      <Animated.View key={`${month.y}-${month.m}`} entering={FadeIn.duration(180)} style={styles.grid}>
        {Array.from({ length: lead }, (_, i) => (
          <View key={`pad${i}`} style={styles.cell} />
        ))}
        {Array.from({ length }, (_, i) => {
          const day = { y: month.y, m: month.m, d: i + 1 };
          const n = dayNumber(day);
          const disabled = n < dayNumber(min) || n > dayNumber(max);
          const selected = n === dayNumber(value);
          return (
            <View key={i} style={styles.cell}>
              <PressableScale
                haptic="selection"
                disabled={disabled}
                onPress={() => onChange({ ...value, ...day })}
                accessibilityLabel={new Intl.DateTimeFormat(localeTag(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(day.y, day.m - 1, day.d)))}
                accessibilityState={{ selected, disabled }}
                style={[styles.day, selected ? { backgroundColor: colors.accent } : null]}>
                <Text variant="secondary" weight={selected ? 800 : 600} maxFontSizeMultiplier={1.2} style={{ color: selected ? colors.textOnAccent : colors.text }}>
                  {i + 1}
                </Text>
              </PressableScale>
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

function Body({ initial, timeZone, minIso, onDone }: { initial: string | null; timeZone: string; minIso: string; onDone: (iso: string) => void }) {
  const { t, lang } = useT();
  const now = toWall(minIso, timeZone);
  const [wall, setWall] = useState<Wall>(() => {
    if (initial) {
      const w = toWall(initial, timeZone);
      return { ...w, min: Math.floor(w.min / 5) * 5 };
    }
    return { ...addDays(now, 1), h: 19, min: 0 };
  });
  const [step, setStep] = useState<'date' | 'time'>('date');
  const pm = wall.h >= 12;
  const hour12 = wall.h % 12 === 0 ? 12 : wall.h % 12;
  const setHour = (h12: number, isPm: boolean) => setWall((w) => ({ ...w, h: (h12 % 12) + (isPm ? 12 : 0) }));
  const iso = fromWall(wall, timeZone);
  const past = iso <= minIso;

  return (
    <View style={styles.sheet}>
      <SegmentedControl
        segments={[
          { value: 'date', label: t('social.datetime.date') },
          { value: 'time', label: t('social.datetime.time') },
        ]}
        value={step}
        onChange={setStep}
      />
      {step === 'date' ? (
        <Calendar
          value={wall}
          min={now}
          max={addDays(now, 729)}
          onChange={(w) => {
            setWall(w);
            setStep('time');
          }}
        />
      ) : (
        <View style={styles.time}>
          <Wheel values={HOURS} value={hour12} format={(v) => String(v)} onChange={(h) => setHour(h, pm)} label={t('social.datetime.hour')} />
          <Text variant="headline">:</Text>
          <Wheel values={MINUTES} value={wall.min} format={(v) => String(v).padStart(2, '0')} onChange={(min) => setWall((w) => ({ ...w, min }))} label={t('social.datetime.minute')} />
          <View style={styles.ampm}>
            {[false, true].map((isPm) => (
              <Button key={String(isPm)} label={isPm ? t('social.datetime.pm') : t('social.datetime.am')} size="md" variant={isPm === pm ? 'primary' : 'secondary'} onPress={() => setHour(hour12, isPm)} />
            ))}
          </View>
        </View>
      )}
      <Text variant="meta" tone={past ? 'danger' : 'violet'} align="center" accessibilityLiveRegion="polite">
        {eventWhen(iso, timeZone, lang)}
      </Text>
      <Button testID="datetime-set" label={t('social.datetime.set')} disabled={past} onPress={() => onDone(iso)} />
    </View>
  );
}

/** Date and time chooser in the city's time zone, never in the past. */
export function DateTimeField({ label, value, onChange, timeZone, placeholder, clearable, after, testID }: { label: string; value: string | null; onChange: (iso: string | null) => void; timeZone: string; placeholder?: string; clearable?: boolean; after?: string | null; testID?: string }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState<{ minIso: string } | null>(null);
  const [last, setLast] = useState(open);
  if (open && open !== last) setLast(open);
  return (
    <>
      <PickerRow
        testID={testID}
        icon="calendar-outline"
        label={label}
        value={value ? eventWhen(value, timeZone, lang) : null}
        placeholder={placeholder ?? t('social.datetime.notSet')}
        onPress={() => {
          const now = new Date().toISOString();
          setOpen({ minIso: after && after > now ? after : now });
        }}
        onClear={clearable ? () => onChange(null) : undefined}
        clearLabel={t('social.datetime.clear')}
      />
      <Sheet visible={open !== null} onClose={() => setOpen(null)} title={label}>
        {last ? (
          <Body
            key={last.minIso}
            initial={value}
            timeZone={timeZone}
            minIso={last.minIso}
            onDone={(iso) => {
              onChange(iso);
              setOpen(null);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: space[3], paddingBottom: space[2] },
  month: { flexDirection: 'row', alignItems: 'center' },
  monthTitle: { flex: 1, textAlign: 'center' },
  hidden: { opacity: 0 },
  week: { flexDirection: 'row' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  time: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[3], paddingVertical: space[4] },
  wheel: { height: ROW * 3, width: 72 },
  wheelItem: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  highlight: { position: 'absolute', left: 0, right: 0, top: ROW, height: ROW, borderRadius: radius.md },
  ampm: { gap: space[2] },
});
