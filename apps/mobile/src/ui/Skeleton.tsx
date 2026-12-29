import { useEffect, useState } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { cancelAnimation, Easing, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { radius as radii } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useReducedMotionPref } from '@/motion/useMotion';

/** Shimmer placeholder shaped like the content it stands in for. Fades out when the content replaces it. */
export function Skeleton({ width = '100%', height = 16, radius = radii.sm, style }: { width?: DimensionValue; height?: DimensionValue; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, isDark } = useTheme();
  const reduced = useReducedMotionPref();
  const [w, setWidth] = useState(0);
  const x = useSharedValue(0);

  useEffect(() => {
    if (reduced || w === 0) return;
    x.value = 0;
    x.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(x);
  }, [reduced, w, x]);

  const shine = useAnimatedStyle(() => ({ transform: [{ translateX: -w + x.value * w * 2 }] }));
  const highlight = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.75)';

  return (
    <Animated.View
      exiting={FadeOut.duration(180)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceSunken, overflow: 'hidden' }, style]}>
      <View style={StyleSheet.absoluteFill} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {!reduced && w > 0 ? (
          <Animated.View style={[StyleSheet.absoluteFill, shine]}>
            <LinearGradient colors={['transparent', highlight, 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
}
