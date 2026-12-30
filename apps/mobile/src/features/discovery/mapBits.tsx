import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { radius, space, type MapPin } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { Img } from '@/ui/Img';
import { PlaceArt } from '@/ui/PlaceArt';
import { eventWhen } from '@/util/dates';
import { useCoverTag, claimCover } from './transition';
import { openEventBySlug } from './nav';

/** The selected pin: a dot that grows with a spring and a ring that pulses (still with reduced motion). */
export function SelectedPin({ color }: { color: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const pulse = useSharedValue(0);
  const scale = useSharedValue(reduced ? 1 : 0.4);

  useEffect(() => {
    scale.set(withSpring(1, spring.bouncy));
    if (reduced) return;
    pulse.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(pulse);
  }, [reduced, pulse, scale]);

  const ring = useAnimatedStyle(() => ({ opacity: reduced ? 0.6 : 0.8 * (1 - pulse.value), transform: [{ scale: reduced ? 1 : 0.6 + pulse.value }] }));
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View style={styles.pinBox} pointerEvents="none">
      <Animated.View style={[styles.ring, { borderColor: colors.violet }, ring]} />
      <Animated.View style={[styles.dot, { backgroundColor: color, borderColor: colors.accent }, dot]} />
    </View>
  );
}

export function YouDot() {
  const { colors } = useTheme();
  return (
    <View style={styles.youBox} pointerEvents="none">
      <View style={[styles.you, { backgroundColor: '#2F6FED', borderColor: colors.surfaceRaised }]} />
    </View>
  );
}

export const EventPinCard = memo(function EventPinCard({ pin, timezone, width }: { pin: MapPin; timezone: string; width?: number }) {
  const { colors } = useTheme();
  const { t, lang } = useT();
  const tag = useCoverTag('event', pin.id, 'map');
  const when = pin.startsAt ? eventWhen(pin.startsAt, timezone, lang) : '';
  return (
    <PressableScale
      testID={`map-card-${pin.id}`}
      kind="card"
      onPress={() => {
        claimCover('event', pin.id, 'map');
        openEventBySlug(pin.citySlug, pin.slug);
      }}
      accessibilityLabel={[pin.title, when, pin.isFree || pin.startsAt ? pin.priceLabel : ''].filter(Boolean).join(', ')}
      style={[styles.card, { backgroundColor: colors.surfaceRaised }, width ? { width } : null]}>
      <Animated.View {...tag} style={styles.cover}>
        {pin.coverUrl ? (
          <Img image={{ id: pin.id, urls: { sm: pin.coverUrl, md: pin.coverUrl, lg: pin.coverUrl }, width: 1, height: 1, color: pin.color, alt: null, attribution: null }} size="sm" style={StyleSheet.absoluteFill} />
        ) : (
          <PlaceArt seed={pin.id} categoryId={pin.categoryId} style={StyleSheet.absoluteFill} />
        )}
      </Animated.View>
      <View style={styles.text}>
        {when ? (
          <Text variant="meta" tone="violet" numberOfLines={1}>
            {when}
          </Text>
        ) : null}
        <Text variant="bodyStrong" numberOfLines={2}>
          {pin.title}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {pin.isFree ? t('common.free') : pin.startsAt ? pin.priceLabel : ''}
        </Text>
      </View>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  pinBox: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 44, height: 44, borderRadius: 22, borderWidth: 3 },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 4 },
  youBox: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  you: { width: 18, height: 18, borderRadius: 9, borderWidth: 3 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: radius.card, padding: space[2], minHeight: 100, elevation: 6, shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  cover: { width: 84, height: 84, borderRadius: radius.md, overflow: 'hidden' },
  text: { flex: 1, gap: 2 },
});
