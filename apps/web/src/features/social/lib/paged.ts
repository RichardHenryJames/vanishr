'use client';

import type { Page } from '@irl/shared';
import { useInfiniteQuery, type InfiniteData, type QueryKey } from '@tanstack/react-query';

export interface PagedOptions<T> {
  queryKey: QueryKey;
  fetch: (cursor: string | undefined) => Promise<Page<T>>;
  initial?: Page<T> | null;
  enabled?: boolean;
  refetchInterval?: number | false;
}

/** Cursor pagination over an API list, with the server-rendered first page when there is one. */
export function usePaged<T>({ queryKey, fetch, initial, enabled, refetchInterval }: PagedOptions<T>) {
  const query = useInfiniteQuery<Page<T>, Error, InfiniteData<Page<T>>, QueryKey, string | undefined>({
    queryKey,
    queryFn: ({ pageParam }) => fetch(pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: initial ? { pages: [initial], pageParams: [undefined] } : undefined,
    enabled,
    refetchInterval,
  });
  return { ...query, items: query.data?.pages.flatMap((p) => p.items) ?? [] };
}
