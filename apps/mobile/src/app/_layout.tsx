import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/api/queryClient';
import { startAnalytics } from '@/analytics/track';
import { usePush } from '@/push/push';
import { PushPrompt } from '@/push/PushPrompt';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { useReducedMotionPref } from '@/motion/useMotion';
import { useForceUpdate } from '@/updates/useForceUpdate';
import { useOtaAutoChecks } from '@/updates/ota';
import { OverlayHost } from '@/ui/overlay';
import { ToastHost } from '@/ui/Toast';
import { BrandSplash } from '@/features/shell/BrandSplash';
import { ForceUpdate } from '@/features/shell/ForceUpdate';
import { OfflineBanner } from '@/features/shell/OfflineBanner';
import { OtaBanner } from '@/features/shell/OtaBanner';
import { useBoot } from '@/features/shell/useBoot';
import { useServerSync } from '@/features/shell/useServerSync';
import { useAdsStartup, useBackToHome, useSessionEvents } from '@/features/shell/useShellEffects';

export { ErrorScreen as ErrorBoundary } from '@/features/shell/ErrorScreen';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 200, fade: true });

export default function RootLayout() {
  const ready = useBoot();
  if (!ready) return null;
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <QueryClientProvider client={queryClient}>
            <ThemeProvider>
              <Shell />
            </ThemeProvider>
          </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const { colors, isDark } = useTheme();
  const force = useForceUpdate();
  useServerSync();
  useSessionEvents();
  useBackToHome();
  useAdsStartup();
  usePush(true);
  useOtaAutoChecks();

  useEffect(() => {
    startAnalytics();
  }, []);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: colors.background, card: colors.background, text: colors.text, border: colors.border, primary: colors.violet } };
  }, [isDark, colors]);

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.fill} accessibilityElementsHidden={Boolean(force)} importantForAccessibility={force ? 'no-hide-descendants' : 'auto'}>
        <OverlayHost>
          <RootStack />
          <OtaBanner />
          <OfflineBanner />
        </OverlayHost>
        <ToastHost />
        <PushPrompt />
      </View>
      {force ? <ForceUpdate installed={force.installed} required={force.required} /> : null}
      <BrandSplash />
    </NavigationThemeProvider>
  );
}

/** Create flows and sign-in are modals; detail screens cross-fade so the shared cover can travel from the card. */
function screenPresentation(name: string) {
  if (name === 'auth' || name.startsWith('create/')) return { presentation: 'modal' as const, animation: 'slide_from_bottom' as const };
  if (name.startsWith('event/') || name.startsWith('venue/') || name.startsWith('community/')) return { animation: 'fade' as const };
  if (name === 'onboarding') return { animation: 'fade' as const, gestureEnabled: false };
  if (name === 'search' || name === 'map' || name === '(tabs)' || name === 'index') return { animation: 'fade' as const };
  return {};
}

function RootStack() {
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();
  return (
    <Stack
      screenOptions={({ route }) => ({
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        ...screenPresentation(route.name),
        ...(reduced ? { animation: 'fade' as const } : null),
      })}
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
