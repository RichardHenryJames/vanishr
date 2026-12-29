'use client';

import type { Lang } from '@irl/shared';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { supportsViewTransitions } from '@/components/motion/ViewTransition';
import { browserApi } from '@/lib/api/browser';
import { COOKIE, writePreferenceCookie, type ThemePreference } from '@/lib/cookies';
import { getAccessToken } from '@/lib/session/client';

interface PreferencesValue {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (lang: Lang) => void;
}

const PreferencesContext = createContext<PreferencesValue | null>(null);

/**
 * Theme and language. `system` removes the `data-theme` attribute so the `prefers-color-scheme` media query decides (no script, no
 * flash); light and dark set it explicitly. The server reads the same cookies, so the first paint already matches.
 */
export function PreferencesProvider({ initialTheme, children }: { initialTheme: ThemePreference; children: ReactNode }) {
  const router = useRouter();
  const [theme, setThemeState] = useState(initialTheme);

  const setTheme = useCallback((next: ThemePreference) => {
    const apply = () => {
      if (next === 'system') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.dataset.theme = next;
    };
    writePreferenceCookie(COOKIE.theme, next);
    setThemeState(next);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (supportsViewTransitions() && doc.startViewTransition) {
      document.documentElement.classList.add('vt-theme');
      const transition = doc.startViewTransition(apply) as { finished?: Promise<void> };
      void transition.finished?.finally(() => document.documentElement.classList.remove('vt-theme'));
    } else apply();
  }, []);

  const setLanguage = useCallback(
    (lang: Lang) => {
      writePreferenceCookie(COOKIE.lang, lang);
      document.documentElement.lang = lang;
      router.refresh();
      // Keep the account in step so server-generated strings (push text) follow, when there is an account.
      void getAccessToken().then(async (token) => {
        if (token) await browserApi().me.update({ locale: lang }).catch(() => undefined);
      });
    },
    [router],
  );

  const value = useMemo(() => ({ theme, setTheme, setLanguage }), [theme, setTheme, setLanguage]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider');
  return value;
}
