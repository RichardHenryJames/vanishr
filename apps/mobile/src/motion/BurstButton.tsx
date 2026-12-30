import { useContext, useEffect, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Canvas, Circle } from '@shopify/react-native-skia';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconName } from '@/ui/Icon';
import { GlassFill, GlassTargetContext } from '@/ui/Glass';
import { PressableScale } from './PressableScale';
import { duration, spring } from './tokens';
import { useReducedMotionPref } from './useMotion';

const CANVAS = 88;
const CENTRE = CANVAS / 2;
const ANGLES = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);

function Particle({ progress, angle, color }: { progress: SharedValue<number>; angle: number; color: string }) {
  const cx = useDerivedValue(() => CENTRE + Math.cos(angle) * (10 + 26 * progress.value));
  const cy = useDerivedValue(() => CENTRE + Math.sin(angle) * (10 + 26 * progress.value));
  const r = useDerivedValue(() => 3.6 * (1 - progress.value));
  return <Circle cx={cx} cy={cy} r={r} color={color} />;
}

/** Particle burst centred on its parent. Mounted only while bursting so lists do not carry idle canvases. */
export function Burst({ colors, onDone }: { colors: string[]; onDone: () => void }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: duration.hero, easing: Easing.out(Easing.cubic) });
    const timer = setTimeout(onDone, duration.hero + 40);
    return () => clearTimeout(timer);
  }, [progress, onDone]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: CANVAS, height: CANVAS, left: '50%', top: '50%', marginLeft: -CENTRE, marginTop: -CENTRE }}>
      <Canvas style={{ width: CANVAS, height: CANVAS }}>
        {ANGLES.map((a, i) => (
          <Particle key={a} progress={progress} angle={a} color={colors[i % colors.length]!} />
        ))}
      </Canvas>
    </View>
  );
}

export interface BurstButtonProps {
  active: boolean;
  onPress: () => void;
  icon: IconName;
  activeIcon: IconName;
  label: string;
  activeLabel?: string;
  size?: number;
  color?: string;
  activeColor?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Outline-to-filled icon morph with a particle burst and a success haptic when it switches on. */
export function BurstButton({ active, onPress, icon, activeIcon, label, activeLabel, size = 24, color, activeColor, style, testID }: BurstButtonProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const scale = useSharedValue(1);
  const [bursting, setBursting] = useState(false);
  const previous = useRef(active);

  useEffect(() => {
    if (active && !previous.current && !reduced) {
      scale.value = withSequence(withTiming(0.6, { duration: 80 }), withSpring(1, spring.bouncy));
      setBursting(true);
    }
    previous.current = active;
  }, [active, reduced, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const glass = useContext(GlassTargetContext);

  return (
    <PressableScale
      testID={testID}
      haptic={active ? 'tick' : 'success'}
      onPress={onPress}
      accessibilityLabel={active ? (activeLabel ?? label) : label}
      accessibilityState={{ selected: active }}
      style={[{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, style, glass ? { backgroundColor: 'transparent' } : null]}>
      {glass ? <GlassFill target={glass} radius={22} /> : null}
      <Animated.View style={animated}>
        <Icon name={active ? activeIcon : icon} size={size} color={active ? (activeColor ?? colors.violet) : (color ?? colors.text)} />
      </Animated.View>
      {bursting ? <Burst colors={[colors.accent, colors.violet, activeColor ?? colors.accent]} onDone={() => setBursting(false)} /> : null}
    </PressableScale>
  );
}
