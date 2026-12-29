import { useEffect } from 'react';
import { BackHandler } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useFeature, useMeta } from '@/api/meta';
import { adsStore, startAds } from '@/ads/ads';
import { env } from '@/config/env';
import { resetEventOverrides } from '@/features/eventActions';
import { sessionStore } from '@/auth/session';
import { prefs } from '@/state/prefs';
import { showToast } from '@/ui/Toast';
import { tNow } from '@/i18n/useT';

/**
 * A screen opened from a link or notification has nothing underneath: Android back goes to Home instead of leaving the app.
 * The navigator's own handler runs first whenever there is history.
 */
export function useBackToHome() {
  const pathname = usePathname();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack() || pathname === '/home' || pathname === '/' || pathname === '/onboarding') return false;
      router.replace('/home');
      return true;
    });
    return () => sub.remove();
  }, [pathname]);
}

/** Ads start only once the feed is on screen and after consent; the server flag can switch them off at any time. */
export function useAdsStartup() {
  const pathname = usePathname();
  const flag = useFeature('ads', true);
  const meta = useMeta();
  const onboarded = prefs.use((s) => s.onboardingDone);
  const feedShown = pathname === '/home' && onboarded && meta.data !== undefined;

  useEffect(() => {
    if (!feedShown) return;
    const timer = setTimeout(() => void startAds(flag), 2500);
    return () => clearTimeout(timer);
  }, [feedShown, flag]);

  useEffect(() => {
    adsStore.set({ enabled: env.adsEnabledAtBuild && flag });
  }, [flag]);
}

/** Tells the person when the server signed them out, and drops optimistic card state left by the previous person. */
export function useSessionEvents() {
  const status = sessionStore.use((s) => s.status);
  const notice = sessionStore.use((s) => s.notice);

  useEffect(() => {
    if (status === 'signedOut') resetEventOverrides();
  }, [status]);

  useEffect(() => {
    if (notice !== 'forced') return;
    showToast({
      message: tNow('auth.signedOutNotice'),
      icon: 'lock-closed',
      actionLabel: tNow('shell.signInAction'),
      onAction: () => router.push({ pathname: '/auth', params: { reason: 'generic' } }),
    });
  }, [notice]);
}
