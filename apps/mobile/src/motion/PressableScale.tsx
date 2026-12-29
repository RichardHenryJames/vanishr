import type { ReactNode } from 'react';
import { Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { haptics } from '@/util/haptics';
import { duration, pressScale, spring } from './tokens';
import { useReducedMotionPref } from './useMotion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** `card` shrinks less than a small control. */
  kind?: 'card' | 'control';
  haptic?: 'tick' | 'toggle' | 'success' | 'selection' | null;
}

/** Press-in shrinks with a snappy spring, release bounces back. With reduced motion only the opacity changes. */
export function PressableScale({ children, style, kind = 'control', haptic = null, onPressIn, onPressOut, onPress, disabled, accessibilityRole = 'button', ...rest }: PressableScaleProps) {
  const scale = useSharedValue(1);
  const dim = useSharedValue(1);
  const reduced = useReducedMotionPref();
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: dim.value }));

  return (
    <AnimatedPressable
      {...rest}
      accessibilityRole={accessibilityRole}
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        if (reduced) dim.set(withTiming(0.7, { duration: duration.fast }));
        else scale.set(withSpring(kind === 'card' ? pressScale.card : pressScale.control, spring.snappy));
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        dim.set(withTiming(1, { duration: duration.fast }));
        scale.set(withSpring(1, spring.bouncy));
        onPressOut?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (haptic) haptics[haptic]();
        onPress?.(e);
      }}
      style={[style, animated, disabled ? { opacity: 0.5 } : null]}>
      {children}
    </AnimatedPressable>
  );
}
