'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import '@/features/discovery/map/map.css';
import type { LatLng } from '@irl/shared';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { foldCredit, loadMapLibre, webglSupported } from '@/features/discovery/map/maplibre';
import { useI18n } from '@/i18n/client';
import { useConfig } from '@/lib/config';
import { roundPoint } from './geo';

interface PinMapProps {
  center: LatLng;
  value: LatLng | null;
  onChange: (point: LatLng) => void;
}

const NUDGE = 0.0001;

/** A map to drop one pin: tap, drag, or focus the pin and use the arrow keys. */
export default function PinMap({ center, value, onChange }: PinMapProps) {
  const { t } = useI18n();
  const { mapStyleUrl } = useConfig();
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const change = useRef(onChange);
  const point = useRef(value);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [start] = useState(value ?? center);
  const pinLabel = value ? t('social.location.pinned', { lat: value.lat.toFixed(5), lng: value.lng.toFixed(5) }) : t('social.location.noPin');

  useEffect(() => {
    change.current = onChange;
    point.current = value;
  }, [onChange, value]);

  useEffect(() => {
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let credit: ReturnType<typeof setTimeout> | undefined;
    const fail = () => {
      if (!cancelled) setFailed(true);
    };
    (async () => {
      try {
        if (!webglSupported()) return fail();
        const lib = await loadMapLibre();
        if (cancelled || !host.current) return;
        const instance = new lib.Map({ container: host.current, style: mapStyleUrl, center: [start.lng, start.lat], zoom: point.current ? 15 : 12, attributionControl: { compact: true } });
        instance.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
        map.current = instance;
        timeout = setTimeout(fail, 15_000);
        instance.once('load', () => {
          clearTimeout(timeout);
          if (cancelled) return;
          if (host.current) credit = foldCredit(host.current);
          setReady(true);
        });
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'irl-pin';
        element.innerHTML = '<span style="background:var(--color-accent);color:var(--color-on-accent);font-weight:800">●</span>';
        const pin = new lib.Marker({ element, draggable: true, anchor: 'bottom' });
        pin.on('dragend', () => {
          const next = pin.getLngLat();
          change.current(roundPoint({ lat: next.lat, lng: next.lng }));
        });
        element.addEventListener('keydown', (event) => {
          const moves: Record<string, [number, number]> = { ArrowUp: [NUDGE, 0], ArrowDown: [-NUDGE, 0], ArrowLeft: [0, -NUDGE], ArrowRight: [0, NUDGE] };
          const move = moves[event.key];
          const at = point.current;
          if (!move || !at) return;
          event.preventDefault();
          event.stopPropagation();
          change.current(roundPoint({ lat: at.lat + move[0], lng: at.lng + move[1] }));
        });
        marker.current = pin;
        if (point.current) pin.setLngLat([point.current.lng, point.current.lat]).addTo(instance);
        instance.on('click', (event) => change.current(roundPoint({ lat: event.lngLat.lat, lng: event.lngLat.lng })));
      } catch {
        fail();
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      clearTimeout(credit);
      marker.current?.remove();
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, [mapStyleUrl, start]);

  useEffect(() => {
    const pin = marker.current;
    const instance = map.current;
    if (!pin || !instance || !value) return;
    pin.setLngLat([value.lng, value.lat]).addTo(instance);
    pin.getElement().setAttribute('aria-label', pinLabel);
    if (!instance.getBounds().contains([value.lng, value.lat])) instance.easeTo({ center: [value.lng, value.lat], zoom: Math.max(instance.getZoom(), 14) });
  }, [value, ready, pinLabel]);

  if (failed) {
    return (
      <p role="status" className="rounded-card bg-sunken p-4 text-secondary font-bold">
        {t('social.location.mapFailed')}
      </p>
    );
  }
  return (
    <div className="irl-map h-72 rounded-card sm:h-80">
      <div ref={host} className="absolute inset-0" role="region" aria-label={t('social.location.mapLabel')} />
      {!ready ? <div className="skeleton absolute inset-0 !rounded-none" /> : null}
    </div>
  );
}
