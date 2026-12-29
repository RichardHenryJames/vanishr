import { useEffect, useState } from 'react';
import * as Font from 'expo-font';
import { loadFonts } from '@/theme/loadFonts';
import { iconFont } from '@/ui/Icon';
import { connectQueryClient } from '@/api/connectivity';
import { session } from '@/auth/session';
import { prefs } from '@/state/prefs';

/** Everything the first screen needs, all local: preferences (city, language, theme), the stored session and fonts. */
async function boot() {
  connectQueryClient();
  await prefs.load();
  await Promise.all([
    session.bootstrap(),
    loadFonts().catch(() => undefined),
    Font.loadAsync(iconFont).catch(() => undefined),
  ]);
}

/** True once the app can render. The splash stays up until then, but never longer than a few seconds. */
export function useBoot(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (live && prefs.get().loaded) setReady(true);
    }, 4000);
    boot()
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        if (live) setReady(true);
      });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return ready;
}
