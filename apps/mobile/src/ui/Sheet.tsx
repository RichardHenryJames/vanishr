import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useReducedMotionPref } from '@/motion/useMotion';
import { duration, spring } from '@/motion/tokens';
import { useT } from '@/i18n/useT';
import { haptics } from '@/util/haptics';
import { Portal, blurTargetRef } from './overlay';
import { Text } from './Text';
import { maxWidths, useSideInset } from './layout';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Fractions of the window height, smallest first. The sheet opens at `initialSnap`. Default: content height. */
  snapPoints?: number[];
  initialSnap?: number;
  children: ReactNode;
}

/**
 * Bottom sheet with snap points, rubber banding, a blurred and dimmed backdrop that follows the drag, a drag handle, keyboard
 * avoidance and swipe down to dismiss. Android back closes it. The backdrop is also a close button for screen readers.
 */
export function Sheet(props: SheetProps) {
  const [mounted, setMounted] = useState(props.visible);
  // Mount as soon as it becomes visible; it unmounts only after the closing animation (onHidden).
  if (props.visible && !mounted) setMounted(true);
  if (!mounted) return null;
  return (
    <Portal onRequestClose={props.onClose}>
      <SheetBody {...props} onHidden={() => setMounted(false)} />
    </Portal>
  );
}

function SheetBody({ visible, onClose, title, snapPoints, initialSnap = 0, children, onHidden }: SheetProps & { onHidden: () => void }) {
  const { colors, isDark } = useTheme();
  const { t } = useT();
  const reduced = useReducedMotionPref();
  const insets = useSafeAreaInsets();
  const { height: screen } = useWindowDimensions();
  const side = useSideInset(maxWidths.sheet);
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const maxHeight = screen - insets.top - space[4];
  const [contentHeight, setContentHeight] = useState(0);
  const sheetHeight = snapPoints ? Math.min(maxHeight, screen * snapPoints[snapPoints.length - 1]!) : Math.min(maxHeight, contentHeight);
  /** Distance the sheet is pushed down from fully open. */
  const offset = useSharedValue(screen);
  const fade = useSharedValue(0);
  const start = useSharedValue(0);

  const snapOffsets = snapPoints ? snapPoints.map((p) => Math.max(0, sheetHeight - screen * p)) : [0];
  const restOffset = snapPoints ? (snapOffsets[initialSnap] ?? 0) : 0;

  const hide = useCallback(() => {
    fade.set(withTiming(0, { duration: duration.base }));
    offset.set(
      withTiming(sheetHeight || screen, { duration: duration.base }, (done) => {
        if (done) scheduleOnRN(onHidden);
      }),
    );
  }, [fade, offset, sheetHeight, screen, onHidden]);

  useEffect(() => {
    if (!visible) {
      hide();
      return;
    }
    if (sheetHeight <= 0) return;
    fade.set(withTiming(1, { duration: duration.base }));
    if (reduced) {
      offset.set(restOffset);
    } else {
      if (offset.get() >= screen) offset.set(sheetHeight);
      offset.set(withSpring(restOffset, spring.gentle));
    }
    if (Platform.OS === 'android') AccessibilityInfo.announceForAccessibility(title ?? '');
  }, [visible, sheetHeight, restOffset, reduced, screen, fade, offset, hide, title]);

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onActivate: () => {
      'worklet';
      start.set(offset.value);
    },
    onUpdate: (e) => {
      'worklet';
      const next = start.value + e.translationY;
      const top = Math.min(...snapOffsets);
      offset.set(next < top ? top - Math.sqrt(top - next) * 3 : next);
    },
    onDeactivate: (e) => {
      'worklet';
      const projected = offset.value + e.velocityY * 0.12;
      const closeAt = Math.max(...snapOffsets) + Math.min(120, sheetHeight * 0.35);
      if (projected > closeAt) {
        scheduleOnRN(onClose);
        return;
      }
      let best = snapOffsets[0]!;
      for (const s of snapOffsets) if (Math.abs(s - projected) < Math.abs(best - projected)) best = s;
      offset.set(withSpring(best, spring.gentle));
      scheduleOnRN(haptics.tick);
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value + Math.min(0, keyboard.value) }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: fade.value * interpolate(offset.value, [0, sheetHeight || 1], [1, 0.2], 'clamp'),
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <BlurView
          blurTarget={blurTargetRef}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={24}
          tint={isDark ? 'dark' : 'default'}
          style={StyleSheet.absoluteFill}
        />
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { left: side, right: side, backgroundColor: colors.surfaceRaised, maxHeight, paddingBottom: insets.bottom + space[3] },
          snapPoints ? { height: sheetHeight } : null,
          sheetStyle,
        ]}
        onLayout={(e) => {
          if (!snapPoints) setContentHeight(e.nativeEvent.layout.height);
        }}>
        <GestureDetector gesture={pan}>
          <View style={styles.header}>
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
            {title ? (
              <Text variant="section" accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
            ) : null}
          </View>
        </GestureDetector>
        <View style={snapPoints ? styles.fill : null}>{children}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', bottom: 0, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: space[4] },
  header: { alignItems: 'center', paddingTop: space[2], paddingBottom: space[2], minHeight: 32 },
  handle: { width: 40, height: 5, borderRadius: 3, marginBottom: space[2] },
  title: { alignSelf: 'stretch' },
  fill: { flex: 1 },
});
