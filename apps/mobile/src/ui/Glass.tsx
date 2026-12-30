import { createContext, useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/theme/ThemeProvider';

/** The view a glass surface blurs (a `BlurTargetView`). */
export type GlassTarget = RefObject<ComponentRef<typeof View> | null>;

/**
 * Glass is only for controls and bars that float over content, never for the content itself. Controls inside a provider of
 * this context render as glass over its target.
 */
export const GlassTargetContext = createContext<GlassTarget | null>(null);

/** Solid where blur is costly (Android before 12) or the person asked iOS to reduce transparency. */
function useGlassAllowed(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduced);
    return () => sub.remove();
  }, []);
  return Platform.OS === 'android' ? Number(Platform.Version) >= 31 : !reduced;
}

/** The frosted backing: fills its parent behind the parent's children. */
export function GlassFill({ target, radius = 0 }: { target: GlassTarget; radius?: number }) {
  const { colors, isDark } = useTheme();
  const glass = useGlassAllowed();
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: radius, borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)' }]}>
      {glass ? <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={50} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceRaised, opacity: glass ? 0.55 : 1 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
