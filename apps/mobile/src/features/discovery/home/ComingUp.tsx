import { StyleSheet, View } from 'react-native';
import { priceText, space, type EventCard } from '@irl/shared';
import { requireSignIn } from '@/auth/gate';
import { eventPlace, useConfidenceLabel } from '@/cards/EventCard';
import { useEventActions } from '@/features/eventActions';
import { localeTag } from '@/i18n';
import { useT } from '@/i18n/useT';
import { BurstButton } from '@/motion/BurstButton';
import { Entrance } from '@/motion/Entrance';
import { PressableScale } from '@/motion/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { AvatarStack } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Icon } from '@/ui/Icon';
import { SectionHeader } from '@/ui/SectionHeader';
import { Text } from '@/ui/Text';
import { mix } from '@/util/color';
import { dateKey, dateParts } from '@/util/dates';
import { openCreatePlan, openEvent, openExplore } from '../nav';

/** A dated event as a ticket: the date is the picture, so it looks right with or without a photo. */
function EventTicket({ event }: { event: EventCard }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const actions = useEventActions(event);
  const note = useConfidenceLabel()(event);
  const start = new Date(event.startsAt!);
  const day = dateParts(dateKey(start, event.timezone), lang);
  const time = new Intl.DateTimeFormat(localeTag(lang), { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: event.timezone }).format(start);
  const line = [time, eventPlace(event)].filter(Boolean).join(' · ');
  const price = priceText(event);
  const cancelled = event.status === 'cancelled';
  return (
    <View style={[styles.ticket, { backgroundColor: colors.surfaceRaised }]}>
      <PressableScale
        testID={`ticket-${event.id}`}
        kind="card"
        onPress={() => openEvent(event, 'home:soon')}
        accessibilityLabel={[event.title, day.long, line, cancelled ? t('plans.status_cancelled') : price, note].filter(Boolean).join(', ')}
        style={styles.press}>
        <View style={[styles.date, { backgroundColor: mix(event.category.color, colors.surfaceRaised, 0.2) }]}>
          <Text variant="label" maxFontSizeMultiplier={1.2} numberOfLines={1}>
            {day.month}
          </Text>
          <Text variant="section" maxFontSizeMultiplier={1.2}>
            {day.day}
          </Text>
          <Text variant="caption" weight={700} tone="secondary" maxFontSizeMultiplier={1.2} numberOfLines={1}>
            {day.weekday}
          </Text>
        </View>
        <View style={styles.text}>
          <Text variant="bodyStrong" weight={800} numberOfLines={2}>
            {event.title}
          </Text>
          <Text variant="meta" tone="secondary" numberOfLines={1}>
            {line}
          </Text>
          <View style={styles.meta}>
            {cancelled ? <Badge tone="danger" label={t('plans.status_cancelled')} /> : price ? <Badge label={price} /> : null}
            {note ? <Badge tone="violet" label={note} /> : null}
            {event.friendsGoing.count > 0 ? <AvatarStack users={event.friendsGoing.sample} total={event.friendsGoing.count} size={20} max={3} /> : null}
          </View>
        </View>
      </PressableScale>
      {cancelled || event.status === 'completed' ? null : (
        <BurstButton
          testID={`ticket-going-${event.id}`}
          active={actions.going}
          onPress={actions.toggleGoing}
          icon="walk-outline"
          activeIcon="checkmark-circle"
          label={`${t('discovery.home.going')}: ${event.title}`}
          activeLabel={`${t('discovery.home.goingDone')}: ${event.title}`}
          style={[styles.go, { backgroundColor: colors.surfaceSunken }]}
        />
      )}
    </View>
  );
}

function StartPlanCard() {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <PressableScale
      testID="home-start-plan"
      kind="card"
      haptic="tick"
      onPress={() => requireSignIn('create', () => openCreatePlan({}))}
      accessibilityLabel={`${t('discovery.home.startPlan')}. ${t('discovery.home.startPlanHint')}`}
      style={[styles.ticket, styles.dashed, { borderColor: colors.borderStrong }]}>
      <View style={[styles.date, { backgroundColor: colors.accent }]}>
        <Icon name="add" size={32} color={colors.textOnAccent} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" weight={800}>
          {t('discovery.home.startPlan')}
        </Text>
        <Text variant="meta" tone="secondary">
          {t('discovery.home.startPlanHint')}
        </Text>
      </View>
    </PressableScale>
  );
}

/** Dated events soonest first; while there are few, an invitation to start a plan. */
export function ComingUp({ events, startPlan }: { events: EventCard[]; startPlan: boolean }) {
  const { t } = useT();
  return (
    <View>
      <SectionHeader
        title={events.length ? t('discovery.home.comingUp') : t('discovery.home.startSomething')}
        onSeeAll={events.length ? () => openExplore({ segment: 'events' }) : undefined}
      />
      <View style={styles.list}>
        {events.map((e, i) => (
          <Entrance key={e.id} index={i}>
            <EventTicket event={e} />
          </Entrance>
        ))}
        {startPlan ? <StartPlanCard /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: space[4], gap: space[3] },
  ticket: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: 20, padding: space[3] },
  dashed: { gap: space[3], borderWidth: 2, borderStyle: 'dashed' },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  date: { width: 60, minHeight: 72, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: space[1] },
  text: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2], marginTop: space[1] },
  go: { width: 44, height: 44, borderRadius: 22 },
});
