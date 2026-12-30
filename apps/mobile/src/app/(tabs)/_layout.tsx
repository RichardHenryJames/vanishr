import { useState } from 'react';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { CreateSheet } from '@/features/social/create/CreateSheet';
import { TabBar } from '@/features/shell/TabBar';
import { GlassScene } from '@/features/shell/GlassScene';
import { useReducedMotionPref } from '@/motion/useMotion';
import { prefs } from '@/state/prefs';
import { useTheme } from '@/theme/ThemeProvider';

/** Home, Explore, Create, Activity, Profile. Android back returns to Home from any other tab before leaving the app. */
export default function TabsLayout() {
  const onboarded = prefs.use((s) => s.onboardingDone);
  const [createOpen, setCreateOpen] = useState(false);
  const { colors } = useTheme();
  const reduced = useReducedMotionPref();

  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <>
      <Tabs
        backBehavior="firstRoute"
        tabBar={(props) => <TabBar {...props} createOpen={createOpen} onCreate={() => setCreateOpen((open) => !open)} />}
        screenLayout={({ children }) => <GlassScene>{children}</GlassScene>}
        screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'fade', sceneStyle: { backgroundColor: colors.background } }}>
        <Tabs.Screen name="home" />
        <Tabs.Screen name="explore" />
        <Tabs.Screen name="create" />
        <Tabs.Screen name="activity" />
        <Tabs.Screen name="profile" />
      </Tabs>
      <CreateSheet visible={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}
