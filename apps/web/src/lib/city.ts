import 'server-only';
import type { City, MetaResponse } from '@irl/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { load, serverApi } from '@/lib/api/server';
import { COOKIE, isCitySlug } from '@/lib/cookies';
import { FALLBACK_META, pickCity } from '@/lib/meta';

export interface MetaResult {
  meta: MetaResponse;
  /** True when `/v1/meta` could not be loaded and the built-in list of metros is shown. */
  degraded: boolean;
}

/** Reference data (cities, categories, interests, venue types). Cached for five minutes, like the API. */
export const getMeta = cache(async (): Promise<MetaResult> => {
  const result = await load(() => serverApi({ revalidate: 300, tags: ['meta'] }).meta.get());
  return result.ok ? { meta: result.data, degraded: false } : { meta: FALLBACK_META, degraded: true };
});

/** The visitor's city: the `irl_city` cookie when it names a live city, else the first live city. */
export const getCity = cache(async (): Promise<City> => {
  const [{ meta }, jar] = await Promise.all([getMeta(), cookies()]);
  const slug = jar.get(COOKIE.city)?.value;
  return pickCity(meta, isCitySlug(slug) ? slug : null);
});
