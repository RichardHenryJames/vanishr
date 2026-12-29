'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Live media query. False on the server and during hydration. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  );
}

/**
 * Updates the address bar without a server round trip; `useSearchParams` follows. Filters replace the entry, so Back leaves the
 * page instead of stepping through every tap.
 */
export function replaceUrl(href: string): void {
  window.history.replaceState(null, '', href);
}
