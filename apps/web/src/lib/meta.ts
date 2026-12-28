import type { City, MetaResponse } from '@irl/shared';

const metro = (slug: string, name: string, nameLocal: string, lat: number, lng: number, radiusKm: number): City => ({
  id: slug, slug, name, nameLocal, countryCode: 'IN', timezone: 'Asia/Kolkata', currency: 'INR', locale: 'en',
  center: { lat, lng }, radiusKm, status: 'live',
});

/**
 * The eight launch metros, used only when `/v1/meta` cannot be reached so the city selector and shell still work.
 * Never used for content. Ids equal slugs here, which is how the UI knows the list is the fallback.
 */
export const FALLBACK_CITIES: City[] = [
  metro('blr', 'Bengaluru', 'ಬೆಂಗಳೂರು', 12.9716, 77.5946, 40),
  metro('bom', 'Mumbai', 'मुंबई', 19.076, 72.8777, 45),
  metro('del', 'Delhi NCR', 'दिल्ली', 28.6139, 77.209, 60),
  metro('hyd', 'Hyderabad', 'హైదరాబాద్', 17.385, 78.4867, 40),
  metro('pnq', 'Pune', 'पुणे', 18.5204, 73.8567, 35),
  metro('maa', 'Chennai', 'சென்னை', 13.0827, 80.2707, 40),
  metro('ccu', 'Kolkata', 'কলকাতা', 22.5726, 88.3639, 40),
  metro('amd', 'Ahmedabad', 'અમદાવાદ', 23.0225, 72.5714, 35),
];

export const FALLBACK_META: MetaResponse = {
  cities: FALLBACK_CITIES,
  categories: [],
  interests: [],
  venueTypes: [],
  minAppVersion: { android: '0.0.0', ios: '0.0.0', web: '0.0.0' },
  features: {},
  webBaseUrl: '',
};

/** True when the list came from the fallback (ids equal slugs), so features that need real ids can say so. */
export function isFallbackCity(city: City): boolean {
  return city.id === city.slug;
}

export function pickCity(meta: Pick<MetaResponse, 'cities'>, slug: string | null | undefined): City {
  const live = meta.cities.filter((c) => c.status === 'live');
  return live.find((c) => c.slug === slug) ?? live[0] ?? meta.cities[0] ?? FALLBACK_CITIES[0]!;
}

/** Live cities first (in the API's order), then coming-soon ones. Hidden cities never appear. */
export function orderCities(cities: City[]): City[] {
  const visible = cities.filter((c) => c.status !== 'hidden');
  return [...visible.filter((c) => c.status === 'live'), ...visible.filter((c) => c.status === 'coming_soon')];
}
