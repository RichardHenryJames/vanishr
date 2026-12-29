import { useMemo } from 'react';
import type { City } from '@irl/shared';
import { api } from '@/api/client';
import { useMeta } from '@/api/meta';
import { sessionStore, session } from '@/auth/session';
import { track } from '@/analytics/track';
import { prefs } from '@/state/prefs';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/** The city the person picked; falls back to the first live city so screens are never empty while onboarding is skipped. */
export function useCurrentCity(override?: string | null) {
  const stored = prefs.use((s) => s.citySlug);
  const meta = useMeta();
  const wanted = override || stored;
  const city = useMemo(() => {
    const cities = meta.data?.cities ?? [];
    return (wanted ? cities.find((c) => c.slug === wanted) : cities.find((c) => c.status === 'live')) ?? null;
  }, [meta.data, wanted]);
  return {
    slug: wanted ?? city?.slug ?? null,
    city,
    timezone: city?.timezone ?? DEFAULT_TIMEZONE,
    currency: city?.currency ?? 'INR',
    meta,
  };
}

export function selectCity(city: City) {
  if (prefs.get().citySlug === city.slug) return;
  prefs.update({ citySlug: city.slug });
  track('city_selected', { props: { city: city.slug } });
  if (sessionStore.get().status === 'signedIn') {
    api.me
      .update({ cityId: city.id })
      .then((me) => session.adoptUser(me))
      .catch(() => undefined);
  }
}

export function cityDisplayName(city: City | null, lang: 'en' | 'hi'): string {
  if (!city) return '';
  return lang === 'hi' && city.nameLocal ? city.nameLocal : city.name;
}
