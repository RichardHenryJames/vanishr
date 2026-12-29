import { useMemo } from 'react';
import type { City, Lang } from '@irl/shared';
import { useMeta } from '@/api/meta';
import { track } from '@/analytics/track';
import { cityName, sortCities } from '@/state/cities';
import { prefs } from '@/state/prefs';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/** The city the person picked; falls back to the first live city so screens are never empty while onboarding is skipped. */
export function useCurrentCity(override?: string | null) {
  const stored = prefs.use((s) => s.citySlug);
  const meta = useMeta();
  const wanted = override || stored;
  const city = useMemo(() => {
    const cities = meta.data?.cities ?? [];
    return (wanted ? cities.find((c) => c.slug === wanted) : sortCities(cities).find((c) => c.status === 'live')) ?? null;
  }, [meta.data, wanted]);
  return {
    slug: wanted ?? city?.slug ?? null,
    city,
    timezone: city?.timezone ?? DEFAULT_TIMEZONE,
    currency: city?.currency ?? 'INR',
    meta,
  };
}

/** The shell (`useServerSync`) carries the new city to the server for signed-in people. */
export function selectCity(city: City) {
  if (prefs.get().citySlug === city.slug) return;
  prefs.update({ citySlug: city.slug });
  track('city_selected', { props: { city: city.slug } });
}

export function cityDisplayName(city: City | null, lang: Lang): string {
  return city ? cityName(city, lang) : '';
}
