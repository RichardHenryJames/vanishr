'use client';

import type { LatLng } from '@irl/shared';
import { useCallback, useSyncExternalStore } from 'react';

export type NearMeStatus = 'idle' | 'locating' | 'on' | 'denied' | 'unavailable';

/**
 * "Near me": the browser is asked for a position only when the visitor taps the button, and the coordinates are kept in memory
 * only (this module variable): never stored, never logged, gone when the tab closes. The API sees them only as query parameters
 * on the requests that need distances.
 */
let state: { status: NearMeStatus; coords: LatLng | null } = { status: 'idle', coords: null };
const listeners = new Set<() => void>();

function set(next: typeof state) {
  state = next;
  for (const fn of listeners) fn();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useNearMe() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => state);

  const request = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return set({ status: 'unavailable', coords: null });
    set({ status: 'locating', coords: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => set({ status: 'on', coords: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
      (err) => set({ status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable', coords: null }),
      { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 10_000 },
    );
  }, []);

  const clear = useCallback(() => set({ status: 'idle', coords: null }), []);

  return { status: snapshot.status, coords: snapshot.coords, request, clear };
}

/** Test hook. */
export function __resetNearMe(): void {
  set({ status: 'idle', coords: null });
}
