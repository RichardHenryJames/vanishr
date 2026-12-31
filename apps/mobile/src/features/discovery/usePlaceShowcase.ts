import { useMemo } from 'react';
import { useInfiniteQuery, useQuery, type QueryKey } from '@tanstack/react-query';
import { api } from '@/api/client';
import { splitShowcase } from './showcase';

export interface ShowcaseQuery {
  city: string;
  category?: string;
  type?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
}

/** The photo gallery (paged) and the popular places for the rows below it; null while the places view is not shown. */
export function usePlaceShowcase(query: ShowcaseQuery | null, lang: string, userId: string) {
  const sort = query?.lat !== undefined ? ('distance' as const) : ('popular' as const);
  // Old results stay up while filters change, but never another city's.
  const sameCity = <T,>(previous: T | undefined, last: { queryKey: QueryKey } | undefined) =>
    (last?.queryKey[4] as ShowcaseQuery | null | undefined)?.city === query?.city ? previous : undefined;
  // Under 'hangouts', so changing "I'm going" elsewhere refreshes these lists too.
  const photos = useInfiniteQuery({
    queryKey: ['hangouts', 'gallery', lang, userId, query],
    queryFn: ({ pageParam }) => api.hangouts.list({ ...query!, sort, photo: true, limit: 24, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: query !== null,
    placeholderData: sameCity,
  });
  const popular = useQuery({
    queryKey: ['hangouts', 'popular', lang, userId, query],
    queryFn: () => api.hangouts.list({ ...query!, sort, limit: 30 }),
    enabled: query !== null,
    placeholderData: sameCity,
  });
  const { pictured, rest } = useMemo(() => splitShowcase(photos.data?.pages.flatMap((p) => p.items) ?? [], popular.data?.items ?? []), [photos.data, popular.data]);
  return {
    pictured,
    rest,
    pending: (photos.isPending && !pictured.length) || (popular.isPending && !rest.length),
    failed: photos.isError || popular.isError,
    stale: photos.isPlaceholderData || popular.isPlaceholderData,
    hasMore: Boolean(photos.hasNextPage),
    loadingMore: photos.isFetchingNextPage,
    loadMore: () => void photos.fetchNextPage(),
    refetch: () => Promise.all([photos.refetch(), popular.refetch()]),
  };
}
