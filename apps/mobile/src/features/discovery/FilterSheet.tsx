import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { space, type CategoryChip } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { localeTag } from '@/i18n';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Switch } from '@/ui/Switch';
import { showToast } from '@/ui/Toast';
import { dateParts } from '@/util/dates';
import { calendarBounds, DateCalendar } from './DateCalendar';
import { NO_FILTERS, PRICE_STEPS, RADIUS_STEPS, type EventFilters, type SortOption, type WhenFilter } from './filters';

export interface FilterSheetProps {
  visible: boolean;
  value: EventFilters;
  categories: CategoryChip[];
  today: string;
  currency: string | null;
  onApply: (filters: EventFilters) => void;
  onClose: () => void;
  /**
   * Asks for location (only ever after a tap); resolves false when it is not available. Leave it out to hide the distance
   * and sort choices (the map orders by ranking and has no radius).
   */
  ensureLocation?: () => Promise<boolean>;
}

export function FilterSheet({ visible, onClose, ...props }: FilterSheetProps) {
  const { t } = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('discovery.filters.title')} snapPoints={[0.85]}>
      <FilterForm onClose={onClose} {...props} />
    </Sheet>
  );
}

/** A bare number when no city says which currency. */
export function formatAmount(amount: number, currency: string | null, lang: 'en' | 'hi'): string {
  try {
    return new Intl.NumberFormat(localeTag(lang), { style: currency ? 'currency' : 'decimal', currency: currency ?? undefined, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return String(amount);
  }
}

function FilterForm({ value, categories, today, currency, onApply, onClose, ensureLocation }: Omit<FilterSheetProps, 'visible'>) {
  const { t, lang } = useT();
  const [draft, setDraft] = useState(value);
  const [calendar, setCalendar] = useState(value.date !== null);
  const set = (patch: Partial<EventFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const bounds = calendarBounds(today);

  const needsLocation = async (patch: Partial<EventFilters>) => {
    if (await ensureLocation?.()) set(patch);
    else showToast({ message: t('discovery.filters.needsLocation'), icon: 'location-outline' });
  };

  const when: { value: WhenFilter | null; label: string }[] = [
    { value: null, label: t('common.anytime') },
    { value: 'today', label: t('common.today') },
    { value: 'tomorrow', label: t('common.tomorrow') },
    { value: 'weekend', label: t('common.weekend') },
    { value: 'week', label: t('common.thisWeek') },
  ];
  const sorts: { value: SortOption; label: string }[] = [
    { value: 'relevance', label: t('discovery.filters.sortRelevance') },
    { value: 'date', label: t('discovery.filters.sortDate') },
    { value: 'popular', label: t('discovery.filters.sortPopular') },
    { value: 'distance', label: t('discovery.filters.sortDistance') },
  ];

  return (
    <View style={styles.fill}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Group title={t('discovery.filters.when')}>
          {when.map((w) => (
            <Chip
              key={w.value ?? 'any'}
              label={w.label}
              selected={!draft.date && draft.when === w.value}
              onPress={() => {
                setCalendar(false);
                set({ when: w.value, date: null });
              }}
            />
          ))}
          <Chip
            testID="filter-date"
            icon="calendar-outline"
            label={draft.date ? dateParts(draft.date, lang).long : t('discovery.explore.pickDate')}
            selected={draft.date !== null}
            onPress={() => setCalendar((c) => !c)}
          />
        </Group>
        {calendar ? (
          <Animated.View entering={FadeInDown.duration(220)}>
            <DateCalendar value={draft.date} min={bounds.min} max={bounds.max} onSelect={(date) => set({ date, when: null })} />
          </Animated.View>
        ) : null}

        <Group title={t('discovery.filters.category')}>
          <Chip label={t('common.all')} selected={draft.category === null} onPress={() => set({ category: null })} />
          {categories.map((c) => (
            <Chip key={c.id} label={c.name} color={c.color} selected={draft.category === c.id} onPress={() => set({ category: draft.category === c.id ? null : c.id })} />
          ))}
        </Group>

        <Animated.View layout={LinearTransition.duration(200)}>
          <View style={styles.switchRow}>
            <Text variant="subsection" accessibilityRole="header" style={styles.flex}>
              {t('discovery.filters.price')}
            </Text>
            <Text variant="secondary" tone="secondary">
              {t('discovery.filters.freeOnly')}
            </Text>
            <Switch testID="filter-free" label={t('discovery.filters.freeOnly')} value={draft.free} onValueChange={(free) => set({ free, priceMax: null })} />
          </View>
          {!draft.free ? (
            <View style={styles.chips}>
              <Chip label={t('discovery.filters.priceAny')} selected={draft.priceMax === null} onPress={() => set({ priceMax: null })} />
              {PRICE_STEPS.map((amount) => (
                <Chip
                  key={amount}
                  label={t('discovery.filters.priceUnder', { amount: formatAmount(amount, currency, lang) })}
                  selected={draft.priceMax === amount}
                  onPress={() => set({ priceMax: amount })}
                />
              ))}
            </View>
          ) : null}
        </Animated.View>

        {ensureLocation ? (
          <>
            <Group title={t('discovery.filters.distance')} note={t('discovery.filters.distanceNote')}>
              <Chip label={t('discovery.filters.distanceAny')} selected={draft.radiusKm === null} onPress={() => set({ radiusKm: null })} />
              {RADIUS_STEPS.map((km) => (
                <Chip key={km} label={t('discovery.filters.distanceWithin', { km })} selected={draft.radiusKm === km} onPress={() => void needsLocation({ radiusKm: km })} />
              ))}
            </Group>

            <Group title={t('discovery.filters.sort')}>
              {sorts.map((s) => (
                <Chip
                  key={s.value}
                  label={s.label}
                  selected={draft.sort === s.value}
                  onPress={() => (s.value === 'distance' ? void needsLocation({ sort: s.value }) : set({ sort: s.value }))}
                />
              ))}
            </Group>
          </>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          testID="filter-reset"
          variant="ghost"
          label={t('discovery.filters.reset')}
          onPress={() => {
            setCalendar(false);
            setDraft(NO_FILTERS);
          }}
          style={styles.reset}
        />
        <Button
          testID="filter-apply"
          label={t('discovery.filters.apply')}
          onPress={() => {
            onApply(draft);
            onClose();
          }}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="subsection" accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.chips}>{children}</View>
      {note ? (
        <Text variant="caption" tone="tertiary">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { gap: space[5], paddingBottom: space[4] },
  group: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginBottom: space[2] },
  footer: { flexDirection: 'row', gap: space[2], paddingTop: space[2] },
  reset: { paddingHorizontal: space[3] },
});
