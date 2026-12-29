import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Appearance, StyleSheet, View, useColorScheme } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Canvas, Image as SkiaImage, makeImageFromView, type SkImage } from '@shopify/react-native-skia';
import { dark, light, type ColorTheme, type ThemeName } from '@irl/shared';
import { prefs, type ThemePref } from '@/state/prefs';
import { duration } from '@/motion/tokens';
import { useReducedMotionPref } from '@/motion/useMotion';

interface ThemeContextValue {
  colors: ColorTheme;
  scheme: ThemeName;
  isDark: boolean;
  pref: ThemePref;
  setPref: (pref: ThemePref) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  colors: light,
  scheme: 'light',
  isDark: false,
  pref: 'system',
  setPref: () => undefined,
});

export const useTheme = () => useContext(ThemeContext);

/**
 * Theme provider. Changing the theme takes a Skia snapshot of the current screen, applies the new theme underneath and fades the
 * snapshot out: a cross-fade with no flash. Falls back to an instant change if the snapshot is unavailable or motion is reduced.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const pref = prefs.use((s) => s.theme);
  const reduced = useReducedMotionPref();
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const [snapshot, setSnapshot] = useState<SkImage | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const fade = useSharedValue(0);

  useEffect(() => {
    Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
  }, [pref]);

  const scheme: ThemeName = (pref === 'system' ? system : pref) === 'dark' ? 'dark' : 'light';

  const clearSnapshot = useCallback(() => setSnapshot(null), []);

  const setPref = useCallback(
    async (next: ThemePref) => {
      if (next === prefs.get().theme) return;
      if (!reduced && rootRef.current) {
        try {
          const image = await makeImageFromView(rootRef as unknown as Parameters<typeof makeImageFromView>[0]);
          if (image) {
            fade.set(1);
            setSnapshot(image);
            prefs.update({ theme: next });
            // Let the new theme render underneath before the old picture starts to fade.
            requestAnimationFrame(() => {
              fade.set(
                withTiming(0, { duration: duration.base + 60, easing: Easing.out(Easing.quad) }, (finished) => {
                  if (finished) scheduleOnRN(clearSnapshot);
                }),
              );
            });
            return;
          }
        } catch {
          // fall through to the instant change
        }
      }
      prefs.update({ theme: next });
    },
    [clearSnapshot, fade, reduced],
  );

  const overlayStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  const value = useMemo<ThemeContextValue>(
    () => ({ colors: scheme === 'dark' ? dark : light, scheme, isDark: scheme === 'dark', pref, setPref: (p) => void setPref(p) }),
    [scheme, pref, setPref],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View
        ref={rootRef}
        collapsable={false}
        style={[styles.root, { backgroundColor: value.colors.background }]}
        onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {children}
      </View>
      {snapshot ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, overlayStyle]}>
          <Canvas style={{ width: size.width, height: size.height }}>
            <SkiaImage image={snapshot} x={0} y={0} width={size.width} height={size.height} fit="fill" />
          </Canvas>
        </Animated.View>
      ) : null}
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
