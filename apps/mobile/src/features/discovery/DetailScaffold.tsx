import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View, type RefreshControlProps, type ScrollViewProps } from 'react-native';
import Animated, { Extrapolation, FadeInDown, interpolate, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurTargetView } from 'expo-blur';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@irl/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { useT } from '@/i18n/useT';
import { useReducedMotionPref } from '@/motion/useMotion';
import { Text } from '@/ui/Text';
import { IconButton } from '@/ui/IconButton';
import { CreditInset } from '@/ui/Credit';
import { GlassFill, GlassTargetContext } from '@/ui/Glass';
import { centred, maxWidths } from '@/ui/layout';

export interface DetailScaffoldProps {
  title: string;
  heroHeight: number;
  hero: ReactNode;
  /** Floating buttons at the top right (share, save). */
  actions?: ReactNode;
  /** Sticky bar at the bottom. */
  bottom?: ReactNode;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  children: ReactNode;
  testID?: string;
}

/** Detail page frame: parallax photo, a glass title bar that fades in, glass floating actions and a sticky bottom bar. */
export function DetailScaffold({ title, heroHeight, hero, actions, bottom, refreshControl, children, testID }: DetailScaffoldProps) {
  const { colors } = useTheme();
  const { t } = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotionPref();
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    y.set(event.contentOffset.y);
  });

  const media = useAnimatedStyle(() => {
    if (reduced) return {};
    const offset = y.value;
    return { transform: [{ translateY: offset > 0 ? offset * 0.4 : offset / 2 }, { scale: offset < 0 ? 1 - offset / heroHeight : 1 }] };
  });
  const barStart = heroHeight - insets.top - 120;
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [barStart, barStart + 60], [0, 1], Extrapolation.CLAMP) }));
  // Light status icons while the photo is behind them; the theme's own style once the title bar covers it.
  const focused = useIsFocused();
  const [overPhoto, setOverPhoto] = useState(true);
  useAnimatedReaction(
    () => y.value < barStart + 30,
    (next, previous) => {
      if (next !== previous) scheduleOnRN(setOverPhoto, next);
    },
  );

  return (
    <View testID={testID} style={[styles.fill, { backgroundColor: colors.background }]}>
      {focused && overPhoto ? <StatusBar style="light" /> : null}
      <BlurTargetView ref={contentRef} style={styles.fill}>
      {/* It renders a Reanimated ScrollView, so the worklet scroll handler goes straight through. */}
      <KeyboardAwareScrollView
        onScroll={onScroll as unknown as ScrollViewProps['onScroll']}
        scrollEventThrottle={16}
        bottomOffset={space[6]}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: (bottom ? 96 : space[8]) + insets.bottom }}>
        <View style={{ height: heroHeight, overflow: 'hidden' }}>
          <CreditInset.Provider value={space[6]}>
            <Animated.View style={[StyleSheet.absoluteFill, media]}>{hero}</Animated.View>
          </CreditInset.Provider>
          <LinearGradient pointerEvents="none" colors={['rgba(23,26,44,0.45)', 'rgba(23,26,44,0)']} style={[styles.topScrim, { height: insets.top + 72 }]} />
        </View>
        <Animated.View entering={FadeInDown.delay(120).duration(360)} style={[styles.content, centred(maxWidths.column), { backgroundColor: colors.background }]}>
          {children}
        </Animated.View>
      </KeyboardAwareScrollView>
      </BlurTargetView>

      <View style={styles.topBar} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, bar]} pointerEvents="none">
          <GlassFill target={contentRef} />
        </Animated.View>
        <GlassTargetContext.Provider value={contentRef}>
          <View style={[styles.barRow, { marginTop: insets.top }]} pointerEvents="box-none">
            <IconButton testID="detail-back" icon="arrow-back" label={t('common.back')} background={colors.surfaceRaised} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home' as Href))} />
            <Animated.View style={[styles.barTitle, bar]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text variant="bodyStrong" numberOfLines={1}>
                {title}
              </Text>
            </Animated.View>
            {actions}
          </View>
        </GlassTargetContext.Provider>
      </View>

      {bottom ? (
        <Animated.View
          entering={FadeInDown.delay(220).springify().damping(22)}
          style={[styles.bottom, { paddingBottom: insets.bottom + space[2] }]}>
          <GlassFill target={contentRef} />
          <View style={[styles.bottomRow, centred(maxWidths.column)]}>{bottom}</View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topScrim: { position: 'absolute', left: 0, right: 0, top: 0 },
  content: { marginTop: -space[6], borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: space[5], gap: space[6] },
  topBar: { position: 'absolute', left: 0, right: 0, top: 0 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[3], minHeight: 56 },
  barTitle: { flex: 1 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: space[2], paddingHorizontal: space[4] },
  bottomRow: { flexDirection: 'row', gap: space[2], alignItems: 'center' },
});
