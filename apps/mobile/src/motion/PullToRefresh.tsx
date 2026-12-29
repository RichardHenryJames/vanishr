import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useNativeGesture, usePanGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';
import { spring } from './tokens';

const THRESHOLD = 68;
const HOLD = 56;
const MAX = 120;
const SIZE = 34;
const RADIUS = 13;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Brand-ring pull to refresh with a haptic at the threshold. The pan runs alongside the list's native scroll gesture and only pulls
 * while the list is at the top, so it works on Android where the scroll view does not report overscroll.
 */
export function PullToRefresh({ refreshing, onRefresh, label, children }: { refreshing: boolean; onRefresh: () => void; label: string; children: (onScroll: ReturnType<typeof useAnimatedScrollHandler>) => ReactNode }) {
  const { colors } = useTheme();
  const scrollY = useSharedValue(0);
  const pull = useSharedValue(0);
  const armed = useSharedValue(false);
  const busy = useSharedValue(refreshing);
  const spin = useSharedValue(0);

  useEffect(() => {
    busy.value = refreshing;
    pull.value = withSpring(refreshing ? HOLD : 0, spring.gentle);
    if (refreshing) {
      spin.value = 0;
      spin.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(spin);
    }
  }, [refreshing, busy, pull, spin]);

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });

  const native = useNativeGesture({});
  const pan = usePanGesture({
    activeOffsetY: 10,
    failOffsetX: [-18, 18],
    onUpdate: (e) => {
      'worklet';
      if (busy.value) return;
      if (scrollY.value > 0.5) {
        pull.set(0);
        return;
      }
      pull.set(Math.min(MAX, Math.max(0, pull.value + e.changeY * 0.5)));
      if (!armed.value && pull.value >= THRESHOLD) {
        armed.set(true);
        scheduleOnRN(haptics.tick);
      } else if (armed.value && pull.value < THRESHOLD) {
        armed.set(false);
      }
    },
    onFinalize: () => {
      'worklet';
      if (busy.value) return;
      if (armed.value) {
        armed.set(false);
        pull.set(withSpring(HOLD, spring.gentle));
        scheduleOnRN(onRefresh);
      } else {
        pull.set(withSpring(0, spring.gentle));
      }
    },
  });
  const gesture = useSimultaneousGestures(pan, native);

  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pull.value / 24),
    transform: [
      { translateY: pull.value - HOLD / 2 - SIZE / 2 },
      { rotate: busy.value ? `${spin.value * 360}deg` : `${(pull.value / THRESHOLD) * 270}deg` },
      { scale: Math.min(1, 0.6 + (pull.value / THRESHOLD) * 0.4) },
    ],
  }));
  const circleProps = useAnimatedProps(() => ({
    strokeDashoffset: busy.value ? CIRCUMFERENCE * 0.28 : CIRCUMFERENCE * (1 - Math.min(0.9, pull.value / THRESHOLD)),
  }));

  return (
    <View
      style={styles.fill}
      accessibilityActions={[{ name: 'refresh', label }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'refresh') onRefresh();
      }}>
      <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} accessibilityLiveRegion="polite" accessibilityLabel={refreshing ? label : undefined}>
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={colors.border} strokeWidth={4} fill="none" />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={colors.violet}
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={circleProps}
            fill="none"
          />
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={4} fill={colors.accent} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.fill, contentStyle]}>
        <GestureDetector gesture={gesture}>{children(onScroll) as React.JSX.Element}</GestureDetector>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  ring: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', zIndex: 1 },
});
