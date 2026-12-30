import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { priceText, radius, space, type EventCard as Event } from '@irl/shared';
import { useT } from '@/i18n/useT';
import { useEventActions } from '@/features/eventActions';
import { ConfidenceBadge, distanceText, EventCover, eventPlace } from '@/cards/EventCard';
import { Badge } from '@/ui/Badge';
import { Text } from '@/ui/Text';
import { cardWhen } from '@/util/dates';
import { useCoverTag } from './transition';
import { ToggleButton } from './ToggleButton';
import { openEvent } from './nav';

export const HERO_SURFACE = 'hero';

/** A hero slide: photo with parallax, scrim, the essentials and the two big actions. */
export function HeroSlide({ event, media }: { event: Event; media: (node: ReactNode) => ReactNode }) {
  const { t, lang } = useT();
  const { saved, going, toggleSave, toggleGoing } = useEventActions(event);
  const tag = useCoverTag('event', event.id, HERO_SURFACE);
  const when = cardWhen(event, lang);
  const meta = [eventPlace(event), distanceText(event.distanceKm), priceText(event)].filter(Boolean).join(' · ');
  return (
    <View style={styles.slide}>
      {media(
        <Animated.View {...tag} style={StyleSheet.absoluteFill}>
          <EventCover event={event} size="lg" style={StyleSheet.absoluteFill} />
        </Animated.View>,
      )}
      <LinearGradient pointerEvents="none" colors={['rgba(23,26,44,0.05)', 'rgba(23,26,44,0.35)', 'rgba(23,26,44,0.94)']} locations={[0.3, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <Pressable
        testID={`hero-${event.id}`}
        style={StyleSheet.absoluteFill}
        onPress={() => openEvent(event, HERO_SURFACE)}
        accessibilityRole="button"
        accessibilityLabel={[event.title, when, meta].filter(Boolean).join(', ')}
      />
      <View style={styles.badges} pointerEvents="none">
        {event.status === 'cancelled' ? <Badge tone="danger" label={t('plans.status_cancelled')} /> : null}
        <ConfidenceBadge confidence={event.confidence} />
        {event.price.isFree ? <Badge tone="accent" label={t('common.free')} /> : null}
      </View>
      <View style={styles.bottom} pointerEvents="box-none">
        <View pointerEvents="none" style={styles.text}>
          {when ? (
            <Text variant="meta" tone="accent" numberOfLines={1}>
              {when}
            </Text>
          ) : null}
          <Text variant="headline" tone="onDark" numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {event.title}
          </Text>
          <Text variant="secondary" tone="onDark" numberOfLines={1} style={styles.meta}>
            {meta}
          </Text>
        </View>
        <View style={styles.actions} pointerEvents="box-none">
          <ToggleButton
            look="solid"
            active={going}
            onPress={toggleGoing}
            icon="walk-outline"
            activeIcon="checkmark-circle"
            label={t('discovery.home.going')}
            activeLabel={t('discovery.home.goingDone')}
            disabled={event.status === 'cancelled' || event.status === 'completed'}
            style={styles.going}
          />
          <ToggleButton
            look="onImage"
            active={saved}
            onPress={toggleSave}
            icon="bookmark-outline"
            activeIcon="bookmark"
            label={t('common.save')}
            activeLabel={t('common.saved')}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slide: { flex: 1, borderRadius: radius.xl, overflow: 'hidden' },
  badges: { position: 'absolute', top: space[3], left: space[3], flexDirection: 'row', gap: space[1] },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space[4], gap: space[3] },
  text: { gap: 2 },
  meta: { opacity: 0.9 },
  actions: { flexDirection: 'row', gap: space[2], alignItems: 'center' },
  going: { flex: 1 },
});
