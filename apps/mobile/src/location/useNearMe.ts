import { useCallback, useState } from 'react';
import * as Location from 'expo-location';
import type { LatLng } from '@irl/shared';
import { createStore } from '@/state/createStore';

/**
 * "Near me": foreground permission is requested only when the person taps, the position is held in memory only (never persisted,
 * never logged) and is sent to the API only as lat/lng query parameters on the request that needs it.
 */
type Status = 'idle' | 'asking' | 'granted' | 'denied' | 'unavailable';

const store = createStore<{ coords: LatLng | null; status: Status }>({ coords: null, status: 'idle' });

export function useNearMe() {
  const coords = store.use((s) => s.coords);
  const status = store.use((s) => s.status);
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (): Promise<LatLng | null> => {
    setBusy(true);
    store.set({ status: 'asking' });
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        store.set({ status: 'denied', coords: null });
        return null;
      }
      const position =
        (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const next = { lat: position.coords.latitude, lng: position.coords.longitude };
      store.set({ coords: next, status: 'granted' });
      return next;
    } catch {
      store.set({ status: 'unavailable' });
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const clear = useCallback(() => store.set({ coords: null, status: 'idle' }), []);

  return { coords, status, busy, request, clear };
}
