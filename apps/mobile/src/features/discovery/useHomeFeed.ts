import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HomeFeed, LatLng } from '@irl/shared';
import { api } from '@/api/client';
import { kv } from '@/storage/kv';

/**
 * The home feed for a city. The last feed without coordinates is kept on the device so a cold start (or no network) shows
 * something real at once. Coordinates are never stored.
 */
export function useHomeFeed(citySlug: string | null, lang: string, coords: LatLng | null, userId: string) {
  const cacheKey = `home.${citySlug}.${lang}`;
  const [cached, setCached] = useState<{ key: string; feed: HomeFeed } | null>(null);

  useEffect(() => {
    if (!citySlug) return;
    let live = true;
    void kv.get<HomeFeed | null>(cacheKey, null).then((feed) => {
      if (live && feed) setCached({ key: cacheKey, feed });
    });
    return () => {
      live = false;
    };
  }, [cacheKey, citySlug]);

  const query = useQuery({
    queryKey: ['home', citySlug, lang, userId, coords?.lat ?? null, coords?.lng ?? null],
    queryFn: () => api.home(citySlug!, coords ?? undefined),
    enabled: Boolean(citySlug),
    // Keep the old feed while "Near me" or a sign-in refetches, but never show another city's feed.
    placeholderData: (previous) => (previous?.city.slug === citySlug ? previous : undefined),
  });

  useEffect(() => {
    // Personal sections (your plans, friends) must not survive a sign-out, so only anonymous feeds are stored.
    if (query.data && !coords && !userId && !query.isPlaceholderData) void kv.set(cacheKey, query.data);
  }, [query.data, query.isPlaceholderData, coords, userId, cacheKey]);

  const feed = query.data ?? (cached?.key === cacheKey ? cached.feed : undefined);
  return { ...query, feed, stale: !query.data && Boolean(feed) };
}
