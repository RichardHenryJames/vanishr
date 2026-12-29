import { useState } from 'react';
import { Image, StyleSheet, useColorScheme, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { brand } from '@irl/shared';
import { useReducedMotionPref } from '@/motion/useMotion';

const ICON = 168; // matches `imageWidth` of the native splash, so the hand-over is seamless

/** The splash ring: takes over from the native splash, a lime ring pulses out from the symbol and the app fades in. */
export function BrandSplash() {
  const system = useColorScheme();
  const [dark] = useState(system === 'dark');
  const [done, setDone] = useState(false);
  const reduced = useReducedMotionPref();
  const ring = useSharedValue(0);
  const fade = useSharedValue(1);

  const start = () => {
    void SplashScreen.hideAsync().catch(() => undefined);
    if (!reduced) ring.set(withTiming(1, { duration: 560, easing: Easing.out(Easing.cubic) }));
    fade.set(
      withDelay(
        reduced ? 0 : 380,
        withTiming(0, { duration: reduced ? 150 : 260 }, (finished) => {
          if (finished) scheduleOnRN(setDone, true);
        }),
      ),
    );
  };

  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value === 0 ? 0 : 1 - ring.value, transform: [{ scale: 0.5 + ring.value * 1.6 }] }));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  if (done) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: dark ? brand.midnight : brand.ivory }, overlayStyle]}
      onLayout={start}>
      <View style={styles.center}>
        <Animated.View style={[styles.ring, ringStyle]} />
        <Image
          source={dark ? require('../../../assets/brand/splash-icon-dark.png') : require('../../../assets/brand/splash-icon.png')}
          style={styles.icon}
          resizeMode="contain"
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  icon: { width: ICON, height: ICON },
  ring: { position: 'absolute', width: ICON, height: ICON, borderRadius: ICON / 2, borderWidth: 6, borderColor: brand.lime },
});
