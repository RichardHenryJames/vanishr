'use client';

import type { LatLng } from '@irl/shared';
import { Maximize2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

const MapView = dynamic(() => import('./MapView'), { ssr: false, loading: () => <div className="skeleton absolute inset-0 !rounded-none" /> });

export interface MiniMapProps {
  location: LatLng;
  title: string;
  color: string | null;
  icon: string;
  /** Opens the full map centred here. */
  href?: string;
  className?: string;
}

/** A small, non-interactive map for a detail page. MapLibre is only downloaded once the box is close to the viewport. */
export function MiniMap({ location, title, color, icon, href, className }: MiniMapProps) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const items = useMemo(() => [{ id: 'here', lat: location.lat, lng: location.lng, title, color, icon }], [location.lat, location.lng, title, color, icon]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      const id = setTimeout(() => setNear(true), 0);
      return () => clearTimeout(id);
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: '240px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} className={cn('relative aspect-[16/9] overflow-hidden rounded-card bg-sunken', className)}>
      {near ? <MapView items={items} center={location} zoom={14.5} interactive={false} label={t('discovery.map.placeMap', { name: title })} className="absolute inset-0" /> : null}
      {href ? (
        <Link href={href} className="press absolute start-3 top-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-raised px-4 text-meta font-extrabold shadow-raised">
          <Maximize2 size={16} aria-hidden="true" />
          {t('discovery.map.openInMap')}
        </Link>
      ) : null}
    </div>
  );
}

/** `/map` focused on a point. */
export function mapHref({ lat, lng }: LatLng, zoom = 15): string {
  return `/map?at=${lat.toFixed(5)},${lng.toFixed(5)}&z=${zoom}`;
}

/** Directions in the visitor's maps app. */
export function directionsHref({ lat, lng }: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}
