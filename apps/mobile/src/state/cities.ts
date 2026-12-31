import type { City, Lang } from '@irl/shared';
import { deviceTimeZone } from '@/util/dates';

/** Hindi names of the launch cities; `City.nameLocal` is the city's own script (Kannada, Tamil ...), not Hindi. */
const HINDI: Record<string, string> = {
  blr: 'बेंगलुरु',
  bom: 'मुंबई',
  del: 'दिल्ली NCR',
  hyd: 'हैदराबाद',
  pnq: 'पुणे',
  maa: 'चेन्नई',
  ccu: 'कोलकाता',
  amd: 'अहमदाबाद',
};

const METRO_ORDER = ['blr', 'bom', 'del', 'hyd', 'pnq', 'maa', 'ccu', 'amd'];

export function cityName(city: City, lang: Lang): string {
  if (lang !== 'hi') return city.name;
  return HINDI[city.slug] ?? (city.nameLocal && /[\u0900-\u097F]/.test(city.nameLocal) ? city.nameLocal : city.name);
}

/** With no city resolved: the phone's time zone, and no currency rather than an assumed one. */
export function cityDefaults(city: City | null) {
  return { timezone: city?.timezone ?? deviceTimeZone(), currency: city?.currency ?? null };
}

/** Live cities first (the launch metros in a fixed order), then the coming-soon ones; hidden cities never show. */
export function sortCities(cities: City[]): City[] {
  const rank = (c: City) => {
    const metro = METRO_ORDER.indexOf(c.slug);
    return (c.status === 'live' ? 0 : 100) + (metro === -1 ? 50 : metro);
  };
  return cities.filter((c) => c.status !== 'hidden').sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
