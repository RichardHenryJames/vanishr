import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { onlineManager } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { queryClient } from '@/api/queryClient';
import { session, sessionStore } from '@/auth/session';
import { prefs, useLang } from '@/state/prefs';

/**
 * Keeps the signed-in profile in step with choices made on this device, so screens only need to update `prefs`:
 * the city and language follow to the server, server-localised lists reload after a language change, and a profile that could
 * not load (offline at launch) is retried.
 */
export function useServerSync() {
  const status = sessionStore.use((s) => s.status);
  const user = sessionStore.use((s) => s.user);
  const lang = useLang();
  const citySlug = prefs.use((s) => s.citySlug);
  const meta = useMeta();

  useEffect(() => {
    if (status !== 'signedIn' || user) return;
    const retry = () => void session.refreshUser();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') retry();
    });
    const unsubscribe = onlineManager.subscribe((online) => {
      if (online) retry();
    });
    return () => {
      app.remove();
      unsubscribe();
    };
  }, [status, user]);

  const previousLang = useRef(lang);
  useEffect(() => {
    if (previousLang.current === lang) return;
    previousLang.current = lang;
    void queryClient.invalidateQueries();
    if (user && user.locale !== lang) api.me.update({ locale: lang }).then(session.setUser).catch(() => undefined);
  }, [lang, user]);

  const cityId = meta.data?.cities.find((c) => c.slug === citySlug)?.id;
  const userCity = user?.citySlug;
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !citySlug || !cityId || userCity === citySlug) return;
    // Delayed so that a screen which saved the choice itself (and updated the profile) cancels this.
    const timer = setTimeout(() => api.me.update({ cityId }).then(session.setUser).catch(() => undefined), 1500);
    return () => clearTimeout(timer);
  }, [userId, citySlug, cityId, userCity]);
}
