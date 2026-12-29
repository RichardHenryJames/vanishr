import { type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';
import { spring, stagger } from './tokens';

/**
 * Staggered first entrance: only the first 8 items animate, and only when they mount for the first time (virtualised lists recycle
 * views instead of remounting, so scrolling never replays it). Reanimated skips entering animations when motion is reduced.
 */
export function Entrance({ index = 0, from = 'bottom', style, children }: { index?: number; from?: 'bottom' | 'right'; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  if (index >= stagger.maxItems) return <Animated.View style={style}>{children}</Animated.View>;
  const base = from === 'right' ? FadeInRight : FadeInDown;
  const entering = base
    .delay(index * stagger.step)
    .springify()
    .damping(spring.gentle.damping)
    .stiffness(spring.gentle.stiffness)
    .mass(spring.gentle.mass);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}
