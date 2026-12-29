import type * as MapLibre from 'maplibre-gl';

type Lib = typeof MapLibre;

let loading: Promise<Lib> | null = null;

/** The worker is copied into `public/vendor` by `scripts/copy-maplibre-worker.mjs` (predev and prebuild). */
export const WORKER_URL = '/vendor/maplibre-gl-worker.mjs';

/** Loads MapLibre once, only in the browser and only when a map is actually shown. */
export function loadMapLibre(): Promise<Lib> {
  loading ??= import('maplibre-gl').then((lib) => {
    lib.setWorkerUrl(new URL(WORKER_URL, window.location.origin).href);
    return lib;
  });
  return loading.catch((error: unknown) => {
    loading = null;
    throw error;
  });
}

export function webglSupported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
