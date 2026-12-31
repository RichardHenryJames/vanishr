import type { ReactNode } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View, type FlatListProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { radius, space, type EventCard, type PlaceItem, type Spot } from '@irl/shared';
import { requireSignIn } from '@/auth/gate';
import { distanceText, EventCover, eventPlace, useConfidenceLabel } from '@/cards/EventCard';
import { VenueCover } from '@/cards/cards';
import { useEventActions } from '@/features/eventActions';
import { useT } from '@/i18n/useT';
import { BurstButton } from '@/motion/BurstButton';
import { Entrance } from '@/motion/Entrance';
import { PressableScale } from '@/motion/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge } from '@/ui/Badge';
import { Icon, type IconName } from '@/ui/Icon';
import { maxWidths } from '@/ui/layout';
import { closeAllOverlays } from '@/ui/overlay';
import { Text } from '@/ui/Text';
import { cardWhen } from '@/util/dates';
import { apiIcon } from '../icons';
import { trackImpression } from '../impressions';
import { openCreatePlan, openEvent, openVenue } from '../nav';
import { todayKey } from '../time';
import { ToggleButton } from '../ToggleButton';
import { useCoverTag } from '../transition';
import { usePlaceGoing, useVenueTypeInfo } from './placeHooks';

const SCRIM = ['rgba(23,26,44,0)', 'rgba(23,26,44,0.6)', 'rgba(23,26,44,0.94)'] as const;

/** A full-bleed photo card: the picture is the card, with the words on a soft scrim over its lower half. */
function PhotoShell({ cover, label, onPress, chips, action, children, testID }: { cover: ReactNode; label: string; onPress: () => void; chips: ReactNode; action?: ReactNode; children: ReactNode; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceSunken }]}>
      <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={label} style={StyleSheet.absoluteFill}>
        {cover}
        <LinearGradient pointerEvents="none" colors={SCRIM} locations={[0, 0.45, 1]} style={styles.scrim} />
      </PressableScale>
      <View style={styles.top} pointerEvents="box-none">
        <View style={styles.chips} pointerEvents="none">
          {chips}
        </View>
        {action}
      </View>
      <View style={styles.bottom} pointerEvents="box-none">
        {children}
      </View>
    </View>
  );
}

/** Title, one line of facts and the going count; the card's label already says them. */
function Words({ title, meta, count, large }: { title: string; meta: string; count: number; large: boolean }) {
  const { colors } = useTheme();
  const { tp } = useT();
  return (
    <View pointerEvents="none" style={styles.words} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text variant={large ? 'section' : 'bodyStrong'} weight={800} tone="onDark" numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {title}
      </Text>
      {meta ? (
        <Text variant="meta" tone="onDark" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.meta}>
          {meta}
        </Text>
      ) : null}
      {count > 0 ? (
        <View style={styles.count}>
          <Icon name="people" size={12} color={colors.textOnDark} />
          <Text variant="caption" weight={800} tone="onDark" maxFontSizeMultiplier={1.3}>
            {tp('going.count', count)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function GlassChip({ icon, label }: { icon: IconName; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.overlay }]}>
      <Icon name={icon} size={12} color={colors.textOnDark} />
      <Text variant="caption" weight={800} tone="onDark" numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </View>
  );
}

/** The two actions of a large card: say you are going, or plan it with friends. */
function Actions({ going, onGoing, onPlan, disabled, name }: { going: boolean; onGoing: () => void; onPlan?: () => void; disabled?: boolean; name: string }) {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <View style={styles.actions} pointerEvents="box-none">
      <ToggleButton
        look="onImage"
        active={going}
        onPress={onGoing}
        icon="walk-outline"
        activeIcon="checkmark-circle"
        label={t('discovery.home.going')}
        activeLabel={t('discovery.home.goingDone')}
        disabled={disabled}
        style={styles.action}
      />
      {onPlan ? (
        <PressableScale haptic="tick" onPress={onPlan} accessibilityLabel={`${t('discovery.home.planIt')}: ${name}`} style={[styles.plan, styles.action, { backgroundColor: colors.accent }]}>
          <Icon name="calendar-outline" size={18} color={colors.textOnAccent} />
          <Text variant="meta" weight={800} tone="onAccent" numberOfLines={2} maxFontSizeMultiplier={1.4} style={styles.shrink}>
            {t('discovery.home.planIt')}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

interface CardProps {
  surface: string;
  /** The spotlight size: bigger words and the two actions. */
  large?: boolean;
  /** No shared-element transition (cards inside a sheet). */
  still?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** An event or idea as a photo card. */
export function EventPhotoCard({ event, surface, large = false, still = false, style }: CardProps & { event: EventCard }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const actions = useEventActions(event);
  const tag = useCoverTag('event', event.id, surface);
  const note = useConfidenceLabel()(event);
  const when = cardWhen(event, lang);
  const place = eventPlace(event);
  const cancelled = event.status === 'cancelled';
  // Ideas are often named after their place; saying it twice adds nothing.
  const meta = [when, place !== event.title ? place : '', distanceText(event.distanceKm)].filter(Boolean).join(' · ');
  const venueId = event.venue?.id;
  const open = () => {
    closeAllOverlays();
    openEvent(event, surface);
  };
  // A dated event carries its time into the plan; an idea is its venue, today.
  const plan = () =>
    requireSignIn('create', () => {
      closeAllOverlays();
      openCreatePlan(event.startsAt ? { eventId: event.id, venueId } : { venueId, date: todayKey(event.timezone) });
    });
  return (
    <View style={style ?? styles.fill}>
      <PhotoShell
        testID={`${surface}-${event.id}`}
        label={[event.title, meta, cancelled ? t('plans.status_cancelled') : null, note].filter(Boolean).join(', ')}
        onPress={open}
        cover={
          <Animated.View {...(still ? {} : tag)} style={StyleSheet.absoluteFill}>
            <EventCover event={event} size={large ? 'lg' : 'md'} style={StyleSheet.absoluteFill} />
          </Animated.View>
        }
        chips={
          <>
            <GlassChip icon={apiIcon(event.category.icon)} label={event.category.name} />
            {cancelled ? <Badge tone="danger" label={t('plans.status_cancelled')} /> : null}
            {note ? <Badge tone="onImage" label={note} /> : null}
            {event.price.isFree ? <Badge tone="accent" label={t('common.free')} /> : null}
          </>
        }
        action={
          <BurstButton
            active={actions.saved}
            onPress={actions.toggleSave}
            icon="bookmark-outline"
            activeIcon="bookmark"
            label={`${t('common.save')}: ${event.title}`}
            activeLabel={`${t('common.saved')}: ${event.title}`}
            color={colors.textOnDark}
            activeColor={colors.accent}
            style={[styles.round, { backgroundColor: colors.overlay }]}
          />
        }>
        <Words title={event.title} meta={meta} count={actions.goingCount} large={large} />
        {large ? (
          <Actions going={actions.going} onGoing={actions.toggleGoing} onPlan={venueId ? plan : undefined} disabled={cancelled || event.status === 'completed'} name={event.title} />
        ) : null}
      </PhotoShell>
    </View>
  );
}

/** A place as a photo card. */
export function PlacePhotoCard({ place, surface, large = false, still = false, style }: CardProps & { place: PlaceItem }) {
  const { colors } = useTheme();
  const { t } = useT();
  const info = useVenueTypeInfo(place.venueType);
  const tag = useCoverTag('venue', place.id, surface);
  const { date, count, going, toggle } = usePlaceGoing(place);
  const meta = [place.locality, distanceText(place.distanceKm)].filter(Boolean).join(' · ');
  const open = () => {
    closeAllOverlays();
    openVenue(place, surface);
  };
  const plan = () =>
    requireSignIn('create', () => {
      closeAllOverlays();
      openCreatePlan({ venueId: place.id, date });
    });
  return (
    <View style={style ?? styles.fill}>
      <PhotoShell
        testID={`${surface}-${place.id}`}
        label={[place.name, info.name, meta].filter(Boolean).join(', ')}
        onPress={open}
        cover={
          <Animated.View {...(still ? {} : tag)} style={StyleSheet.absoluteFill}>
            <VenueCover venue={place} size={large ? 'lg' : 'md'} style={StyleSheet.absoluteFill} />
          </Animated.View>
        }
        chips={
          <>
            <GlassChip icon={info.icon} label={info.name} />
            {place.confidence === 'demo' ? <Badge tone="onImage" label={t('common.sample')} /> : null}
          </>
        }
        action={
          large ? null : (
            <BurstButton
              active={going}
              onPress={toggle}
              icon="walk-outline"
              activeIcon="checkmark-circle"
              label={`${t('discovery.home.going')}: ${place.name}`}
              activeLabel={`${t('discovery.home.goingDone')}: ${place.name}`}
              color={colors.textOnDark}
              activeColor={colors.accent}
              style={[styles.round, { backgroundColor: colors.overlay }]}
            />
          )
        }>
        <Words title={place.name} meta={meta} count={count} large={large} />
        {large ? <Actions going={going} onGoing={toggle} onPlan={plan} name={place.name} /> : null}
      </PhotoShell>
    </View>
  );
}

/** Spotlight cards are 4:5, with the next one peeking when there is more than one. */
export function spotlightSize(screenWidth: number, screenHeight: number, count: number) {
  const width = Math.min(400, Math.min(screenWidth, maxWidths.feed) - space[4] * 2 - (count > 1 ? space[6] : 0));
  return { width, height: Math.round(Math.min(width * 1.25, screenHeight * 0.66)) };
}

const spotViewability = { itemVisiblePercentThreshold: 60, minimumViewTime: 500 };

const trackSpots: NonNullable<FlatListProps<Spot>['onViewableItemsChanged']> = ({ viewableItems }) => {
  for (const token of viewableItems) {
    const spot = token.item as Spot;
    if (spot.kind === 'event') trackImpression('event', spot.event.id, 'home:spotlight');
  }
};

/** The picture-first opening: a swipe of big photo cards. */
export function Spotlight({ spots }: { spots: Spot[] }) {
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const card = spotlightSize(width, height, spots.length);
  return (
    <FlatList
      testID="home-spotlight"
      horizontal
      data={spots}
      keyExtractor={(s) => s.key}
      accessibilityLabel={t('discovery.home.spotlight')}
      showsHorizontalScrollIndicator={false}
      snapToInterval={card.width + space[3]}
      decelerationRate="fast"
      disableIntervalMomentum
      contentContainerStyle={styles.strip}
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      windowSize={3}
      onViewableItemsChanged={trackSpots}
      viewabilityConfig={spotViewability}
      renderItem={({ item, index }) => (
        <Entrance index={index} from="right" style={card}>
          {item.kind === 'event' ? <EventPhotoCard event={item.event} surface="home:spotlight" large /> : <PlacePhotoCard place={item.place} surface="home:spotlight" large />}
        </Entrance>
      )}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { flex: 1, borderRadius: 22, overflow: 'hidden' },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '66%' },
  top: { position: 'absolute', left: space[3], right: space[2], top: space[2], flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: space[1] },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: space[2] + 2, paddingVertical: 3, maxWidth: '100%' },
  round: { width: 44, height: 44, borderRadius: 22 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space[3], gap: space[3] },
  words: { gap: 2, paddingHorizontal: space[1] },
  meta: { opacity: 0.9 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'center' },
  action: { flexGrow: 1 },
  plan: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], minHeight: 48, borderRadius: radius.pill, paddingHorizontal: space[4] },
  shrink: { flexShrink: 1 },
  strip: { paddingHorizontal: space[4], gap: space[3] },
});
