'use client';

import { offered, type Category, type City, type Interest, type Lang, type MetaResponse, type VenueType } from '@irl/shared';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useLocale } from '@/i18n/client';
import { cityLabel } from '@/features/discovery/content/names';
import { track } from '@/lib/analytics';
import { COOKIE, writePreferenceCookie } from '@/lib/cookies';
import { orderCities } from '@/lib/meta';

interface MetaValue {
  meta: MetaResponse;
  /** True when `/v1/meta` was unreachable and only the built-in list of metros is available. */
  degraded: boolean;
  city: City;
  /** Live cities first, then coming-soon ones. */
  cities: City[];
  setCity: (slug: string) => void;
  category: (id: string) => Category | undefined;
  venueType: (id: string) => VenueType | undefined;
  interest: (id: string) => Interest | undefined;
}

const MetaContext = createContext<MetaValue | null>(null);

export function MetaProvider({ meta, degraded, citySlug, children }: { meta: MetaResponse; degraded: boolean; citySlug: string; children: ReactNode }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(citySlug);
  const [prevServer, setPrevServer] = useState(citySlug);
  // The server value wins whenever it changes (navigation, refresh); the local value only bridges the gap while the refresh runs.
  if (prevServer !== citySlug) {
    setPrevServer(citySlug);
    setChosen(citySlug);
  }

  const cities = useMemo(() => orderCities(meta.cities), [meta.cities]);
  const city = useMemo(() => cities.find((c) => c.slug === chosen) ?? cities[0]!, [cities, chosen]);

  const setCity = useCallback(
    (slug: string) => {
      const target = cities.find((c) => c.slug === slug);
      if (!target || target.status !== 'live') return;
      writePreferenceCookie(COOKIE.city, slug);
      setChosen(slug);
      track('city_selected', { props: { city: slug } });
      router.refresh();
    },
    [cities, router],
  );

  const value = useMemo<MetaValue>(() => {
    const categories = new Map(meta.categories.map((c) => [c.id, c]));
    const types = new Map(meta.venueTypes.map((v) => [v.id, v]));
    const interests = new Map(meta.interests.map((i) => [i.id, i]));
    return { meta, degraded, city, cities, setCity, category: (id) => categories.get(id), venueType: (id) => types.get(id), interest: (id) => interests.get(id) };
  }, [meta, degraded, city, cities, setCity]);

  return <MetaContext.Provider value={value}>{children}</MetaContext.Provider>;
}

export function useMeta(): MetaValue {
  const value = useContext(MetaContext);
  if (!value) throw new Error('useMeta must be used inside MetaProvider');
  return value;
}

/** A switch from `/v1/meta`, off when unknown or outside the provider. */
export function useFeature(name: string): boolean {
  return useContext(MetaContext)?.meta.features[name] === true;
}

export function useCity(): { city: City; cities: City[]; setCity: (slug: string) => void } {
  const { city, cities, setCity } = useMeta();
  return { city, cities, setCity };
}

/** Categories and place types this city has something for, plus any selected, so filters never lead to an empty list. */
export function useCityOptions(citySlug: string, keep: (string | undefined)[] = []) {
  const { meta } = useMeta();
  const content = meta.cities.find((c) => c.slug === citySlug)?.content;
  return { categories: offered(meta.categories, content?.categoryIds, keep), venueTypes: offered(meta.venueTypes, content?.venueTypeIds, keep) };
}

/** Name of a record that carries `names: { en, hi }`, in the active language. */
export function useLocalName(): (names: Record<Lang, string> | undefined) => string {
  const locale = useLocale();
  return useCallback((names) => (names ? names[locale] || names.en : ''), [locale]);
}

export function cityDisplayName(city: City, locale: Lang): string {
  return cityLabel(city, locale);
}
