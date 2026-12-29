import { useEffect } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from './Text';
import { Icon, type IconName } from './Icon';

/** Selectable pill: pops and fills lime on select. */
export function Chip({ label, selected = false, onPress, icon, color, style, testID }: { label: string; selected?: boolean; onPress: () => void; icon?: IconName; color?: string; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (selected && !reduced) scale.value = withSequence(withTiming(0.92, { duration: 60 }), withSpring(1, spring.bouncy));
  }, [selected, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[animated, style]}>
      <PressableScale
        testID={testID}
        haptic="selection"
        onPress={onPress}
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        style={[styles.chip, { backgroundColor: selected ? colors.accent : colors.surfaceRaised, borderColor: selected ? colors.accent : colors.border }]}>
        {icon ? <Icon name={icon} size={16} color={selected ? colors.textOnAccent : (color ?? colors.textSecondary)} /> : null}
        <Text variant="meta" style={{ color: selected ? colors.textOnAccent : colors.text }}>
          {label}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: space[4], borderWidth: 1 },
});
