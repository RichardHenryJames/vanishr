import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { brand } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useReducedMotionPref } from '@/motion/useMotion';

function Blob({ color, size, opacity }: { color: string; size: number; opacity: number }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={`blob${color.slice(1)}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#blob${color.slice(1)})`} />
    </Svg>
  );
}

/** Two soft brand-coloured lights drifting slowly behind onboarding. Still with reduced motion. */
export function Aurora() {
  const { isDark } = useTheme();
  const reduced = useReducedMotionPref();
  const drift = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    drift.set(withRepeat(withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(drift);
  }, [reduced, drift]);

  const lime = useAnimatedStyle(() => ({ transform: [{ translateX: drift.value * 60 }, { translateY: drift.value * 40 }, { scale: 1 + drift.value * 0.15 }] }));
  const violet = useAnimatedStyle(() => ({ transform: [{ translateX: -drift.value * 50 }, { translateY: -drift.value * 60 }] }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.lime, lime]}>
        <Blob color={brand.lime} size={360} opacity={isDark ? 0.22 : 0.55} />
      </Animated.View>
      <Animated.View style={[styles.violet, violet]}>
        <Blob color={brand.violet} size={420} opacity={isDark ? 0.28 : 0.3} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  lime: { position: 'absolute', top: -120, left: -130 },
  violet: { position: 'absolute', bottom: -160, right: -170 },
});
