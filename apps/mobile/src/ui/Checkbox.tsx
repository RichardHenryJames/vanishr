import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from '@/motion/PressableScale';
import { useReducedMotionPref } from '@/motion/useMotion';
import { spring } from '@/motion/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

/** A labelled checkbox with a 44 px target. An error shakes it and is announced to screen readers. */
export function Checkbox({ checked, onChange, label, error, testID }: { checked: boolean; onChange: (checked: boolean) => void; label: string; error?: string | null; testID?: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const shake = useSharedValue(0);
  const pop = useSharedValue(1);

  useEffect(() => {
    if (error && !reduced) shake.set(withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 60 }), withTiming(-5, { duration: 50 }), withSpring(0, spring.snappy)));
  }, [error, reduced, shake]);

  useEffect(() => {
    if (checked && !reduced) pop.set(withSequence(withTiming(0.7, { duration: 60 }), withSpring(1, spring.bouncy)));
  }, [checked, reduced, pop]);

  const row = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const box = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <View>
      <Animated.View style={row}>
        <PressableScale
          testID={testID}
          haptic="selection"
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={label}
          onPress={() => onChange(!checked)}
          style={styles.row}>
          <Animated.View style={[styles.box, { backgroundColor: checked ? colors.accent : colors.surfaceRaised, borderColor: error ? colors.danger : checked ? colors.accent : colors.borderStrong }, box]}>
            {checked ? <Icon name="checkmark" size={18} color={colors.textOnAccent} /> : null}
          </Animated.View>
          <Text variant="secondary" style={styles.label}>
            {label}
          </Text>
        </PressableScale>
      </Animated.View>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 44 },
  box: { width: 26, height: 26, borderRadius: radius.xs + 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1 },
  error: { marginTop: space[1] },
});
