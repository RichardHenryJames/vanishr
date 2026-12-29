import 'server-only';
import type { City, MetaResponse } from '@irl/shared';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getMeta } from '@/lib/city';
import { isCitySlug } from '@/lib/cookies';

export interface PageCity {
  city: City;
  meta: MetaResponse;
}

/** The city a `/[city]/…` URL names, or a 404. Coming-soon cities resolve (they show a waitlist); hidden ones do not. */
export const requirePageCity = cache(async (slug: string): Promise<PageCity> => {
  const { meta } = await getMeta();
  const city = isCitySlug(slug) ? meta.cities.find((c) => c.slug === slug && c.status !== 'hidden') : undefined;
  if (!city) notFound();
  return { city, meta };
});
