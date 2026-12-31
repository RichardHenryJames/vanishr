import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { Burst } from '@/motion/BurstButton';
import { PressableScale } from '@/motion/PressableScale';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';

export interface ToggleButtonProps {
  active: boolean;
  onPress: () => void;
  icon: IconName;
  activeIcon: IconName;
  label: string;
  activeLabel?: string;
  /** `solid` is the primary action (lime); `tonal` sits on surfaces; `onImage` sits on photos. */
  look?: 'solid' | 'tonal' | 'onImage';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A labelled toggle that pops and throws particles when it switches on (going, interested, save). */
export function ToggleButton({ active, onPress, icon, activeIcon, label, activeLabel, look = 'tonal', disabled, style, testID }: ToggleButtonProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const scale = useSharedValue(1);
  const [bursting, setBursting] = useState(false);
  const previous = useRef(active);

  useEffect(() => {
    if (active && !previous.current && !reduced) {
      scale.set(withSequence(withTiming(0.92, { duration: 80 }), withSpring(1, spring.bouncy)));
      setBursting(true);
    }
    previous.current = active;
  }, [active, reduced, scale]);

  const done = useCallback(() => setBursting(false), []);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const background =
    look === 'solid' ? (active ? colors.inverse : colors.accent) : look === 'onImage' ? (active ? colors.accent : `${colors.textOnDark}33`) : active ? colors.accentSoft : colors.surfaceSunken;
  const foreground =
    look === 'solid' ? (active ? colors.inverseText : colors.textOnAccent) : look === 'onImage' ? (active ? colors.textOnAccent : colors.textOnDark) : colors.text;
  const text = active ? (activeLabel ?? label) : label;
  // Frosted with an edge, so it reads on dark and bright photos alike.
  const edge = look === 'onImage' && !active ? { borderWidth: 1, borderColor: `${colors.textOnDark}66` } : null;

  return (
    <Animated.View style={[animated, style]}>
      <PressableScale
        testID={testID}
        haptic={active ? 'tick' : 'success'}
        disabled={disabled}
        onPress={onPress}
        accessibilityLabel={text}
        accessibilityState={{ selected: active, disabled }}
        style={[styles.button, { backgroundColor: background }, edge]}>
        <View style={styles.row}>
          <Icon name={active ? activeIcon : icon} size={20} color={foreground} />
          <Text variant="meta" weight={800} numberOfLines={2} align="center" maxFontSizeMultiplier={1.4} style={{ color: foreground, flexShrink: 1 }}>
            {text}
          </Text>
        </View>
      </PressableScale>
      {bursting ? <Burst colors={[colors.accent, colors.violet]} onDone={done} /> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: radius.pill, paddingHorizontal: space[4], alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
});
