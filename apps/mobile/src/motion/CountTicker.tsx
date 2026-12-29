import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Text, type TextProps } from '@/ui/Text';
import { type as typeScale } from '@irl/shared';
import { useLang } from '@/state/prefs';
import { lineHeightFor } from '@/theme/fonts';
import { spring } from './tokens';
import { useReducedMotionPref } from './useMotion';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function Digit({ value, height, reduced, ...text }: { value: number; height: number; reduced: boolean } & Omit<TextProps, 'children'>) {
  const y = useSharedValue(-value * height);
  useEffect(() => {
    y.value = reduced ? -value * height : withSpring(-value * height, spring.bouncy);
  }, [value, height, reduced, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Animated.View style={style}>
        {DIGITS.map((d) => (
          <Text key={d} {...text} style={[{ height, textAlign: 'center' }, text.style]}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/** Odometer style counter. Screen readers hear the plain number. */
export function CountTicker({ count, variant = 'meta', ...text }: { count: number } & Omit<TextProps, 'children'>) {
  const lang = useLang();
  const reduced = useReducedMotionPref();
  const spec = typeScale[variant];
  const height = lineHeightFor(lang, spec.size, spec.line);
  const chars = String(Math.max(0, Math.trunc(count))).split('');
  return (
    <View accessible accessibilityLabel={String(count)} style={{ flexDirection: 'row' }}>
      {chars.map((c, i) => (
        <Digit key={chars.length - i} value={Number(c)} height={height} reduced={reduced} variant={variant} {...text} />
      ))}
    </View>
  );
}
