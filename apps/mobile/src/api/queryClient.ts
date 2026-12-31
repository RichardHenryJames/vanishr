import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@irl/shared';

/** Reference data (/v1/meta: cities, categories, venue types, flags) rarely changes; user data keeps the short default. */
export const STATIC_STALE_MS = 60 * 60_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
    mutations: { retry: false },
  },
});

/** Human-readable message for a failed request, safe to show (the API never echoes request bodies). */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}
