import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { aspect, priceText, radius, space, type EventCard as Event, type Lang } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useEventActions } from '@/features/eventActions';
import { useShownImage } from '@/api/meta';
import { PressableScale } from '@/motion/PressableScale';
import { BurstButton } from '@/motion/BurstButton';
import { useCoverTag } from '@/features/discovery/transition';
import { cardWhen, isIdea } from '@/util/dates';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { Badge } from '@/ui/Badge';
import { AvatarStack } from '@/ui/Avatar';

export function eventPlace(event: Event): string {
  return event.venue?.name ?? event.locationName ?? '';
}

export function distanceText(km: number | null): string | null {
  if (km === null) return null;
  return km < 1 ? `${Math.max(100, Math.round(km * 10) * 100)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function EventCover({ event, style, size = 'md' }: { event: Event; style?: StyleProp<ViewStyle>; size?: 'sm' | 'md' | 'lg' }) {
  const shown = useShownImage();
  const cover = shown(event.cover);
  return cover ? (
    <Img image={cover} size={size} style={style} />
  ) : (
    <PlaceArt seed={event.id} categoryId={event.category.id} style={style} />
  );
}

/** "Sample" for demo content, "Idea" for an undated suggestion; anything else needs no label. */
export function useConfidenceLabel() {
  const { t } = useT();
  return (event: Pick<Event, 'confidence' | 'startsAt'>) => (event.confidence === 'demo' ? t('common.sample') : isIdea(event) ? t('common.idea') : null);
}

export function ConfidenceBadge({ event, onImage = true }: { event: Pick<Event, 'confidence' | 'startsAt'>; onImage?: boolean }) {
  const label = useConfidenceLabel()(event);
  return label ? <Badge tone={onImage ? 'onImage' : 'violet'} label={label} /> : null;
}

function meta(event: Event, lang: Lang) {
  return [eventPlace(event), distanceText(event.distanceKm)].filter(Boolean).join(' · ');
}

export interface EventCardProps {
  event: Event;
  variant?: 'large' | 'compact' | 'preview';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Where the card sits; pass the same value to `openEvent` for the shared-element transition. */
  surface?: string;
}

export const EventCard = memo(function EventCard({ event, variant = 'large', onPress, style, testID, surface = 'list' }: EventCardProps) {
  const { colors } = useTheme();
  const { t, tp, lang } = useT();
  const { saved, toggleSave } = useEventActions(event);
  const coverTag = useCoverTag('event', event.id, surface);
  const when = cardWhen(event, lang);
  const cancelled = event.status === 'cancelled';
  const label = [event.title, cancelled ? t('plans.status_cancelled') : null, when, meta(event, lang), priceText(event)].filter(Boolean).join(', ');
  const save = (
    <BurstButton
      active={saved}
      onPress={toggleSave}
      icon="bookmark-outline"
      activeIcon="bookmark"
      label={t('common.save')}
      activeLabel={t('common.saved')}
      color={variant === 'large' ? colors.textOnDark : colors.textSecondary}
      activeColor={variant === 'large' ? colors.accent : colors.violet}
      style={variant === 'large' ? [styles.saveOnImage, { backgroundColor: colors.overlay }] : undefined}
    />
  );

  if (variant === 'large') {
    return (
      <View style={style}>
        <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={label}>
          <Animated.View {...coverTag} style={styles.largeCover}>
            <EventCover event={event} style={StyleSheet.absoluteFill} />
            <View style={styles.badges}>
              {cancelled ? <Badge tone="danger" label={t('plans.status_cancelled')} /> : null}
              <ConfidenceBadge event={event} />
              {event.price.isFree ? <Badge tone="accent" label={t('common.free')} /> : null}
            </View>
          </Animated.View>
          <View style={styles.body}>
            {when ? (
              <Text variant="meta" tone="violet" numberOfLines={1}>
                {when}
              </Text>
            ) : null}
            <Text variant="eventTitle" numberOfLines={2}>
              {event.title}
            </Text>
            <Text variant="secondary" tone="secondary" numberOfLines={1}>
              {meta(event, lang)}
              {!event.price.isFree && priceText(event) ? ` · ${priceText(event)}` : ''}
            </Text>
            {event.friendsGoing.count > 0 ? (
              <View style={styles.friends}>
                <AvatarStack users={event.friendsGoing.sample} total={event.friendsGoing.count} size={22} max={3} />
                <Text variant="caption" tone="secondary">
                  {tp('going.friendsGoing', event.friendsGoing.count)}
                </Text>
              </View>
            ) : null}
          </View>
        </PressableScale>
        <View style={styles.saveCorner}>{save}</View>
      </View>
    );
  }

  return (
    <View
      style={[styles.compact, variant === 'preview' ? { backgroundColor: colors.surfaceRaised, elevation: 6, padding: space[2], borderRadius: radius.card } : null, style]}>
      <PressableScale testID={testID} kind="card" onPress={onPress} accessibilityLabel={label} style={styles.compactPress}>
        <Animated.View {...coverTag} style={styles.thumb}>
          <EventCover event={event} size="sm" style={StyleSheet.absoluteFill} />
        </Animated.View>
        <View style={styles.compactText}>
          {cancelled || when ? (
            <Text variant="meta" tone={cancelled ? 'danger' : 'violet'} numberOfLines={1}>
              {cancelled ? [t('plans.status_cancelled'), when].filter(Boolean).join(' · ') : when}
            </Text>
          ) : null}
          <Text variant="bodyStrong" numberOfLines={2}>
            {event.title}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {meta(event, lang)}
          </Text>
          <ConfidenceBadge event={event} onImage={false} />
        </View>
      </PressableScale>
      {save}
    </View>
  );
});

const styles = StyleSheet.create({
  largeCover: { aspectRatio: aspect.card, borderRadius: radius.card, overflow: 'hidden' },
  badges: { position: 'absolute', left: space[2], top: space[2], flexDirection: 'row', gap: space[1] },
  saveCorner: { position: 'absolute', right: space[1], top: space[1] },
  saveOnImage: { width: 44, height: 44, borderRadius: 22 },
  body: { paddingTop: space[2], gap: 2 },
  friends: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[1] },
  compact: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  compactPress: { flex: 1, flexDirection: 'row', gap: space[3], alignItems: 'center' },
  thumb: { width: 92, height: 92, borderRadius: radius.md, overflow: 'hidden' },
  compactText: { flex: 1, gap: 2 },
});
