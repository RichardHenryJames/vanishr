import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { newIdempotencyKey, type Page } from '@irl/shared';

/** Keyset pages from the API as one flat list. */
export function useInfinitePage<T>(
  queryKey: QueryKey,
  fetchPage: (cursor: string | undefined) => Promise<Page<T>>,
  options: { enabled?: boolean; refetchInterval?: number | false; staleTime?: number } = {},
) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    ...options,
  });
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };
  return { ...query, items, loadMore };
}

/** Polling interval only while this screen is focused and the app is in the foreground. */
export function useActivePoll(intervalMs: number): number | false {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return focused && active ? intervalMs : false;
}

/** A clock that ticks, so deadlines close on screen without reading the time during render. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Returns the same Idempotency-Key while the submission is unchanged; editing the form creates a new one. */
export function createSubmissionKeys() {
  let last: { signature: string; key: string } | null = null;
  return (payload: unknown): string => {
    const signature = JSON.stringify(payload);
    if (last?.signature !== signature) last = { signature, key: newIdempotencyKey() };
    return last.key;
  };
}

/** Retrying a create after a lost response reuses the key, so it is never duplicated. */
export function useSubmissionKey() {
  const [keyFor] = useState(createSubmissionKeys);
  return keyFor;
}

export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
