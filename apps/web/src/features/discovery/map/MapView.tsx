'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';
import type { LatLng } from '@irl/shared';
import { MapPinOff, RotateCw } from 'lucide-react';
import type * as MapLibre from 'maplibre-gl';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { ApiIcon } from '@/components/ui/Icon';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { prefersDarkText } from '@/lib/color';
import { useConfig } from '@/lib/config';
import { clusterPoints, project, type Bounds, type Cluster, type GeoPoint } from './cluster';
import { foldCredit, loadMapLibre, webglSupported } from './maplibre';

export interface MapItem extends GeoPoint {
  title: string;
  /** Pin colour, from the category or place type. */
  color: string | null;
  /** Lucide icon name from the API. */
  icon: string;
}

export interface MapCameraView {
  lat: number;
  lng: number;
  zoom: number;
  bounds: Bounds;
}

export interface MapController {
  flyTo: (center: LatLng, zoom?: number) => void;
  view: () => MapCameraView | null;
}

export interface MapViewProps {
  items: MapItem[];
  center: LatLng;
  zoom?: number;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Called when the camera settles; `byUser` is true for drags, pinches and wheel zooms. */
  onMove?: (view: MapCameraView, byUser: boolean) => void;
  userLocation?: LatLng | null;
  /** False for the small maps on detail pages: no dragging, pins are not buttons. */
  interactive?: boolean;
  /** Zoom to show every item whenever this changes (once the items for it are there). */
  fitKey?: string;
  label: string;
  className?: string;
  controllerRef?: Ref<MapController>;
}

type Engine = { lib: typeof MapLibre; map: MapLibreMap };

const LOAD_TIMEOUT_MS = 15_000;

function viewOf(map: MapLibreMap): MapCameraView {
  const c = map.getCenter();
  const b = map.getBounds();
  return { lat: c.lat, lng: c.lng, zoom: map.getZoom(), bounds: { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() } };
}

function HtmlMarker({ engine, lat, lng, children }: { engine: Engine; lat: number; lng: number; children: ReactNode }) {
  const [element] = useState(() => document.createElement('div'));
  const marker = useRef<Marker | null>(null);
  useEffect(() => {
    const m = new engine.lib.Marker({ element, anchor: 'center' }).setLngLat([0, 0]);
    marker.current = m;
    return () => {
      m.remove();
      marker.current = null;
    };
  }, [engine, element]);
  useEffect(() => {
    marker.current?.setLngLat([lng, lat]).addTo(engine.map);
  }, [engine, lat, lng]);
  return createPortal(children, element);
}

interface Frame {
  items: MapItem[];
  zoom: number;
  clusters: Cluster<MapItem>[];
  previous: Cluster<MapItem>[];
}

/** Clusters for this zoom level, remembering the last set so new pins can fly out of the cluster they came from. */
function useClusters(items: MapItem[], zoom: number): Frame {
  const rounded = Math.round(zoom * 2) / 2;
  const [frame, setFrame] = useState<Frame>(() => ({ items, zoom: rounded, clusters: clusterPoints(items, rounded), previous: [] }));
  if (frame.items !== items || frame.zoom !== rounded) {
    const next = { items, zoom: rounded, clusters: clusterPoints(items, rounded), previous: frame.clusters };
    setFrame(next);
    return next;
  }
  return frame;
}

function offsetFrom(frame: Frame, cluster: Cluster<MapItem>): CSSProperties {
  const parent = frame.previous.find((p) => p.items.length > 1 && p.items.some((i) => i.id === cluster.key));
  if (!parent) return {};
  const [px, py] = project(parent.lat, parent.lng, frame.zoom);
  const [x, y] = project(cluster.lat, cluster.lng, frame.zoom);
  return { ['--dx' as string]: `${Math.round(px - x)}px`, ['--dy' as string]: `${Math.round(py - y)}px` };
}

/**
 * A MapLibre map (OpenFreeMap tiles by default) with our own HTML pins: they pop in, cluster and split with motion, pulse when
 * selected, and are real buttons for keyboard and screen-reader users. If WebGL or the tiles are unavailable it says so.
 */
export function MapView({ items, center, zoom = 12, selectedId = null, onSelect, onMove, userLocation, interactive = true, fitKey, label, className = 'relative h-full', controllerRef }: MapViewProps) {
  const { t, tn } = useI18n();
  const { mapStyleUrl } = useConfig();
  const container = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [currentZoom, setZoom] = useState(zoom);
  const initial = useRef({ center, zoom, t });
  const moveRef = useRef(onMove);
  const fitted = useRef<string | null>(null);

  useEffect(() => {
    moveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    let credit: ReturnType<typeof setTimeout> | null = null;
    const fail = () => {
      if (!cancelled) setFailed(true);
    };
    (webglSupported() ? loadMapLibre() : Promise.reject(new Error('webgl')))
      .then((lib) => {
        if (cancelled) return;
        const { center: at, zoom: z, t: translate } = initial.current;
        const instance = new lib.Map({
          container: el,
          style: mapStyleUrl,
          center: [at.lng, at.lat],
          zoom: z,
          interactive,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: { compact: true },
          locale: { 'NavigationControl.ZoomIn': translate('discovery.map.zoomIn'), 'NavigationControl.ZoomOut': translate('discovery.map.zoomOut') },
        });
        map = instance;
        if (interactive) instance.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
        instance.touchZoomRotate.disableRotation();
        let styled = false;
        instance.once('styledata', () => {
          styled = true;
        });
        instance.on('error', () => {
          if (!styled) fail();
        });
        timeout = setTimeout(() => {
          if (!instance.loaded()) fail();
        }, LOAD_TIMEOUT_MS);
        instance.once('load', () => {
          if (timeout) clearTimeout(timeout);
          if (cancelled) return;
          credit = foldCredit(el);
          setEngine({ lib, map: instance });
          setZoom(instance.getZoom());
          moveRef.current?.(viewOf(instance), false);
        });
        instance.on('moveend', (event: { originalEvent?: unknown }) => {
          setZoom(instance.getZoom());
          moveRef.current?.(viewOf(instance), Boolean(event.originalEvent));
        });
      })
      .catch(fail);
    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
      if (credit) clearTimeout(credit);
      setEngine(null);
      map?.remove();
    };
  }, [mapStyleUrl, interactive, attempt]);

  // Follow the requested centre (a new city, "near me") after the first paint.
  const centerKey = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;
  const lastCenter = useRef(centerKey);
  useEffect(() => {
    if (!engine || lastCenter.current === centerKey) return;
    lastCenter.current = centerKey;
    const [lat, lng] = centerKey.split(',').map(Number) as [number, number];
    engine.map.easeTo({ center: [lng, lat], duration: 600 });
  }, [engine, centerKey]);

  useEffect(() => {
    if (!engine || fitKey === undefined || fitted.current === fitKey || items.length === 0) return;
    const first = fitted.current === null;
    fitted.current = fitKey;
    const bounds = new engine.lib.LngLatBounds();
    for (const item of items) bounds.extend([item.lng, item.lat]);
    engine.map.fitBounds(bounds, { padding: 56, maxZoom: 15, duration: first ? 0 : 500 });
  }, [engine, fitKey, items]);

  useImperativeHandle(
    controllerRef,
    () => ({
      flyTo: (at, z) => engine?.map.easeTo({ center: [at.lng, at.lat], zoom: z ?? engine.map.getZoom(), duration: 500 }),
      view: () => (engine ? viewOf(engine.map) : null),
    }),
    [engine],
  );

  const frame = useClusters(items, currentZoom);

  const zoomInto = useCallback(
    (cluster: Cluster<MapItem>) => {
      if (!engine) return;
      const bounds = new engine.lib.LngLatBounds();
      for (const item of cluster.items) bounds.extend([item.lng, item.lat]);
      const fit = engine.map.cameraForBounds(bounds, { padding: 80, maxZoom: 17 });
      const next = Math.min(17, Math.max((fit?.zoom ?? 0) || 0, engine.map.getZoom() + 1.5));
      engine.map.easeTo({ center: fit?.center ?? [cluster.lng, cluster.lat], zoom: next, duration: 500 });
    },
    [engine],
  );

  return (
    <div className={cn('irl-map', className)} role="region" aria-label={label}>
      <div ref={container} className="absolute inset-0" />
      {!engine && !failed ? (
        <div className="skeleton absolute inset-0 !rounded-none" role="status">
          <span className="sr-only">{t('discovery.map.loading')}</span>
        </div>
      ) : null}
      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-sunken p-4 text-center" role="alert">
          <MapPinOff size={28} aria-hidden="true" className="text-fg-3" />
          <p className="text-body font-extrabold">{t('discovery.map.failed')}</p>
          {interactive ? <p className="max-w-xs text-secondary text-fg-2">{t('discovery.map.failedBody')}</p> : null}
          <Button
            variant="secondary"
            size="sm"
            leading={<RotateCw size={16} aria-hidden="true" />}
            onClick={() => {
              setFailed(false);
              setAttempt((a) => a + 1);
            }}
          >
            {t('discovery.map.retry')}
          </Button>
        </div>
      ) : null}
      {engine
        ? frame.clusters.map((cluster, index) => {
            const single = cluster.items.length === 1 ? cluster.items[0]! : null;
            const selected = cluster.items.some((i) => i.id === selectedId);
            const style = { ...offsetFrom(frame, cluster), ['--delay' as string]: `${Math.min(index, 8) * 40}ms` } as CSSProperties;
            return (
              <HtmlMarker key={`${cluster.key}:${single ? 'p' : 'c'}`} engine={engine} lat={cluster.lat} lng={cluster.lng}>
                {single ? (
                  interactive ? (
                    <button type="button" className="irl-pin" data-selected={selected} aria-pressed={selected} aria-label={single.title} title={single.title} onClick={() => onSelect?.(single.id)}>
                      <Pin item={single} style={style} />
                    </button>
                  ) : (
                    <span className="irl-pin" data-selected={selected} role="img" aria-label={single.title}>
                      <Pin item={single} style={style} />
                    </span>
                  )
                ) : (
                  <button type="button" className="irl-cluster" aria-label={tn('discovery.map.found', cluster.items.length)} onClick={() => zoomInto(cluster)}>
                    <span style={style}>{cluster.items.length}</span>
                  </button>
                )}
              </HtmlMarker>
            );
          })
        : null}
      {engine && userLocation ? (
        <HtmlMarker engine={engine} lat={userLocation.lat} lng={userLocation.lng}>
          <span className="irl-me block" aria-hidden="true" />
        </HtmlMarker>
      ) : null}
    </div>
  );
}

function Pin({ item, style }: { item: MapItem; style: CSSProperties }) {
  const color = item.color ?? 'var(--color-violet)';
  return (
    <span style={{ ...style, backgroundColor: color }} className={prefersDarkText(item.color) ? 'text-on-accent' : 'text-on-dark'}>
      <ApiIcon name={item.icon} size={18} />
    </span>
  );
}

export default MapView;
