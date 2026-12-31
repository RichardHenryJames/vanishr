import { useMemo } from 'react';
import { useInfiniteQuery, useQuery, type QueryKey } from '@tanstack/react-query';
import { rotated } from '@irl/shared';
import { api } from '@/api/client';
import { splitShowcase } from './showcase';
import { otherVisit, useVisit } from './useVisit';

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
  const [visit, setVisit] = useVisit();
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
  const { pictured, rest } = useMemo(() => {
    // Popular places start somewhere else on each visit; distance order stays as the server sent it.
    const lead = sort === 'popular' ? visit : 0;
    const gallery = photos.data?.pages.flatMap((p, i) => (i === 0 ? rotated(p.items, lead) : p.items)) ?? [];
    return splitShowcase(gallery, rotated(popular.data?.items ?? [], lead));
  }, [photos.data, popular.data, sort, visit]);
  return {
    pictured,
    rest,
    pending: (photos.isPending && !pictured.length) || (popular.isPending && !rest.length),
    failed: photos.isError || popular.isError,
    stale: photos.isPlaceholderData || popular.isPlaceholderData,
    hasMore: Boolean(photos.hasNextPage),
    loadingMore: photos.isFetchingNextPage,
    loadMore: () => void photos.fetchNextPage(),
    refetch: () => {
      setVisit(otherVisit);
      return Promise.all([photos.refetch(), popular.refetch()]);
    },
  };
}
