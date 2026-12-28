import { useSyncExternalStore } from 'react';

/** Minimal external store (no extra dependency): get/set/subscribe plus a selector hook. */
export function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    get: () => state,
    set(patch: Partial<T> | ((current: T) => Partial<T>)) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      listeners.forEach((l) => l());
    },
    subscribe,
    /** The selector must return a stable value (a primitive or a reference held in the state). */
    use<S>(selector: (s: T) => S): S {
      return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
    },
  };
}
