import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { duration, spring } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Portal, blurTargetRef } from './overlay';
import { BlurView } from 'expo-blur';
import { Text } from './Text';
import { Button } from './Button';

export interface DialogAction {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
}

export function Dialog({ visible, title, body, actions, onClose, children }: { visible: boolean; title: string; body?: string; actions: DialogAction[]; onClose: () => void; children?: ReactNode }) {
  if (!visible) return null;
  return (
    <Portal onRequestClose={onClose}>
      <DialogFrame title={title} body={body} actions={actions}>
        {children}
      </DialogFrame>
    </Portal>
  );
}

/**
 * The dialog card itself. A dialog with a text field renders this inside its own component (inside a Portal), so the field's
 * state stays local and typing never lags.
 */
export function DialogFrame({ title, body, actions, children }: { title: string; body?: string; actions: DialogAction[]; children?: ReactNode }) {
  const { colors, isDark } = useTheme();
  const reduced = useReducedMotionPref();
  const scale = useSharedValue(reduced ? 1 : 0.9);
  useEffect(() => {
    scale.value = withSpring(1, spring.snappy);
  }, [scale]);
  const card = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View entering={FadeIn.duration(duration.fast)} exiting={FadeOut.duration(duration.fast)} style={styles.fill}>
      <BlurView blurTarget={blurTargetRef} blurMethod="dimezisBlurViewSdk31Plus" intensity={24} tint={isDark ? 'dark' : 'default'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Animated.View style={[styles.card, { backgroundColor: colors.surfaceRaised }, card]} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Text variant="section" accessibilityRole="header">
            {title}
          </Text>
          {body ? (
            <Text tone="secondary" style={styles.body}>
              {body}
            </Text>
          ) : null}
          {children}
          <View style={styles.actions}>
            {actions.map((a) => (
              <Button key={a.label} testID={a.testID} label={a.label} onPress={a.onPress} variant={a.variant ?? 'primary'} disabled={a.disabled} loading={a.loading} />
            ))}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[6] },
  card: { width: '100%', maxWidth: 420, borderRadius: radius.lg, padding: space[6] },
  body: { marginTop: space[2] },
  actions: { marginTop: space[5], gap: space[2] },
});
