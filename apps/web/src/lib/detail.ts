import 'server-only';
import { cache } from 'react';
import { load, serverApi } from '@/lib/api/server';
import { getI18n } from '@/i18n/server';
import { getSession } from '@/lib/session/server';

/** Detail fetches shared by `generateMetadata`, the page and the OG image within one request. */
export const detailApi = cache(async () => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  return serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
});

export const getEvent = cache(async (city: string, slug: string) => {
  const api = await detailApi();
  return load(() => api.events.bySlug(city, slug));
});

export const getVenue = cache(async (city: string, slug: string) => {
  const api = await detailApi();
  return load(() => api.venues.bySlug(city, slug));
});
