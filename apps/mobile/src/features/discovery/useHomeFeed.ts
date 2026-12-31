import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { HomeFeed, LatLng } from '@irl/shared';
import { api } from '@/api/client';
import { kv } from '@/storage/kv';
import { otherVisit, useVisit } from './useVisit';

/**
 * The home feed for a city: a new mix on every open and every pull to refresh. The last feed without coordinates is kept on
 * the device so a cold start (or no network) shows something real at once. Coordinates are never stored.
 */
export function useHomeFeed(citySlug: string | null, lang: string, coords: LatLng | null, userId: string) {
  const cacheKey = `home.${citySlug}.${lang}`;
  const client = useQueryClient();
  const [cached, setCached] = useState<{ key: string; feed: HomeFeed } | null>(null);
  const [visit, setVisit] = useVisit();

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

  const keyOf = (v: number) => ['home', citySlug, lang, userId, coords?.lat ?? null, coords?.lng ?? null, v];
  const fetchVisit = (v: number) => api.home(citySlug!, coords ?? undefined, v);

  const query = useQuery({
    queryKey: keyOf(visit),
    queryFn: () => fetchVisit(visit),
    enabled: Boolean(citySlug),
    // Keep the old feed while a new mix, "Near me" or a sign-in loads, but never show another city's feed.
    placeholderData: (previous) => (previous?.city.slug === citySlug ? previous : undefined),
  });

  useEffect(() => {
    // Personal sections (your plans, friends) must not survive a sign-out, so only anonymous feeds are stored.
    if (query.data && !coords && !userId && !query.isPlaceholderData) void kv.set(cacheKey, query.data);
  }, [query.data, query.isPlaceholderData, coords, userId, cacheKey]);

  /** Loads another mix and shows it once it has arrived. */
  const shuffle = async () => {
    if (!citySlug) return;
    const next = otherVisit(visit);
    await client.fetchQuery({ queryKey: keyOf(next), queryFn: () => fetchVisit(next), staleTime: 0 });
    setVisit(next);
  };

  const feed = query.data ?? (cached?.key === cacheKey ? cached.feed : undefined);
  return { ...query, feed, stale: !query.data && Boolean(feed), shuffle };
}

