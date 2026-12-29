import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { radius } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from './Text';

export interface Segment<T extends string> {
  value: T;
  label: string;
}

/** Segmented control with a pill that slides to the selection. */
export function SegmentedControl<T extends string>({ segments, value, onChange, style, accessibilityLabel }: { segments: Segment<T>[]; value: T; onChange: (value: T) => void; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, segments.findIndex((s) => s.value === value));
  const item = width > 0 ? (width - 8) / segments.length : 0;
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = reduced ? index * item : withSpring(index * item, spring.snappy);
  }, [index, item, reduced, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: colors.surfaceSunken }, style]}>
      {item > 0 ? <Animated.View style={[styles.pill, { width: item, backgroundColor: colors.surfaceRaised }, pill]} /> : null}
      {segments.map((s) => {
        const selected = s.value === value;
        return (
          <PressableScale
            key={s.value}
            haptic="selection"
            accessibilityRole="tab"
            accessibilityLabel={s.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(s.value)}
            style={styles.item}>
            <Text
              variant="meta"
              align="center"
              // A single long word ("Communities") shrinks to fit instead of breaking mid-word; phrases may use two lines.
              numberOfLines={s.label.includes(' ') ? 2 : 1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              tone={selected ? 'primary' : 'secondary'}>
              {s.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radius.md, padding: 4 },
  pill: { position: 'absolute', left: 4, top: 4, bottom: 4, borderRadius: radius.sm, elevation: 1, shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  item: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
