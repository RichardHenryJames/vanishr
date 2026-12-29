import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';
import { useReducedMotionPref } from './useMotion';

export const AUTO_ADVANCE_MS = 6000;

export interface HeroCarouselProps<T> {
  items: T[];
  keyFor: (item: T) => string;
  /** `media` wraps the picture: it moves at 0.3x of the finger (parallax). */
  renderItem: (item: T, index: number, media: (node: ReactNode) => ReactNode) => ReactNode;
  height: number;
  accessibilityLabel: string;
  slideLabel: (item: T, index: number) => string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Full-bleed snap pager with 0.3x parallax, elastic dots that stretch toward the next page, auto-advance every 6 s that stops as
 * soon as it is touched (and never runs with reduced motion or a screen reader), and a haptic tick on snap.
 */
export function HeroCarousel<T>({ items, keyFor, renderItem, height, accessibilityLabel, slideLabel, style }: HeroCarouselProps<T>) {
  const { width } = useWindowDimensions();
  const page = width - space[4] * 2;
  const interval = page + space[3];
  const reduced = useReducedMotionPref();
  const list = useAnimatedRef<Animated.FlatList<T>>();
  const scrollX = useSharedValue(0);
  const index = useRef(0);
  const [touched, setTouched] = useState(false);
  const [screenReader, setScreenReader] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => sub.remove();
  }, []);

  const goTo = useCallback(
    (next: number, animated = true) => {
      list.current?.scrollToOffset({ offset: next * interval, animated });
    },
    [interval, list],
  );

  useEffect(() => {
    if (touched || reduced || screenReader || items.length < 2) return;
    const timer = setInterval(() => {
      index.current = (index.current + 1) % items.length;
      goTo(index.current);
    }, AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [touched, reduced, screenReader, items.length, goTo]);

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.set(event.contentOffset.x);
  });

  const settle = (offset: number) => {
    const next = Math.round(offset / interval);
    if (next !== index.current) {
      index.current = next;
      if (touched) haptics.tick();
    }
  };

  return (
    <View
      style={style}
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        setTouched(true);
        const delta = e.nativeEvent.actionName === 'increment' ? 1 : -1;
        index.current = Math.max(0, Math.min(items.length - 1, index.current + delta));
        goTo(index.current);
      }}>
      <Animated.FlatList
        ref={list}
        data={items}
        horizontal
        keyExtractor={keyFor}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onTouchStart={() => setTouched(true)}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
        snapToInterval={interval}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space[4], gap: space[3] }}
        getItemLayout={(_, i) => ({ length: interval, offset: interval * i, index: i })}
        initialNumToRender={2}
        windowSize={3}
        renderItem={({ item, index: i }) => (
          <View style={{ width: page, height }} accessibilityLabel={slideLabel(item, i)}>
            {renderItem(item, i, (node) => (
              <ParallaxMedia scrollX={scrollX} index={i} interval={interval}>
                {node}
              </ParallaxMedia>
            ))}
          </View>
        )}
      />
      {items.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {items.map((item, i) => (
            <Dot key={keyFor(item)} index={i} scrollX={scrollX} interval={interval} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ParallaxMedia({ scrollX, index, interval, children }: { scrollX: SharedValue<number>; index: number; interval: number; children: ReactNode }) {
  const reduced = useReducedMotionPref();
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: reduced ? 0 : (scrollX.value - index * interval) * 0.3 }, { scale: reduced ? 1 : 1.04 }],
  }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

function Dot({ index, scrollX, interval }: { index: number; scrollX: SharedValue<number>; interval: number }) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => {
    const distance = scrollX.value / interval - index;
    return {
      width: interpolate(distance, [-1, 0, 1], [8, 24, 8], 'clamp'),
      opacity: interpolate(distance, [-1, 0, 1], [0.35, 1, 0.35], 'clamp'),
    };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: colors.text }, style]} />;
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: space[3], height: space[3] + 8 },
  dot: { height: 8, borderRadius: 4 },
});
