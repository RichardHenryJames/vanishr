import { useEffect, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_LENGTH = 70;

function Badge({ icon }: { icon?: IconName }) {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  const scale = useSharedValue(reduced ? 1 : 0.2);
  const draw = useSharedValue(reduced ? 0 : CHECK_LENGTH);
  useEffect(() => {
    if (reduced) return;
    scale.set(withSpring(1, spring.bouncy));
    draw.set(withDelay(160, withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) })));
  }, [reduced, scale, draw]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const props = useAnimatedProps(() => ({ strokeDashoffset: draw.value }));
  return (
    <Animated.View style={[styles.badge, { backgroundColor: colors.accent }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {icon ? (
        <Icon name={icon} size={48} color={colors.textOnAccent} />
      ) : (
        <Svg width={56} height={56} viewBox="0 0 48 48">
          <AnimatedPath d="M10 25l9 9 19-20" stroke={colors.textOnAccent} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={CHECK_LENGTH} animatedProps={props} />
        </Svg>
      )}
    </Animated.View>
  );
}

/** The celebratory end of a create flow: an animated mark, what happened and what to do next. */
export function SuccessPanel({ title, body, icon, children, testID }: { title: string; body?: string; icon?: IconName; children: ReactNode; testID?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView testID={testID} contentContainerStyle={[styles.wrap, { paddingBottom: insets.bottom + space[6] }]}>
      <Badge icon={icon} />
      <Animated.View entering={FadeInDown.delay(120).duration(260)} style={styles.text} accessibilityLiveRegion="polite">
        <Text variant="headline" align="center" accessibilityRole="header">
          {title}
        </Text>
        {body ? (
          <Text tone="secondary" align="center">
            {body}
          </Text>
        ) : null}
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(220).duration(260)} style={styles.actions}>
        <View style={styles.stack}>{children}</View>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space[6], gap: space[5] },
  badge: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center' },
  text: { gap: space[2], alignItems: 'center' },
  actions: { alignSelf: 'stretch' },
  stack: { gap: space[2] },
});
