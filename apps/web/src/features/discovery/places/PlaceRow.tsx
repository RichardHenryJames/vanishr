'use client';

import { formatDistance, type HangoutCard, type VenueSummary } from '@irl/shared';
import { ChevronRight, Users } from 'lucide-react';
import { PlaceCover, useVenueTypeInfo, YouAreGoing } from '@/components/cards/PlaceCards';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { useI18n } from '@/i18n/client';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/cn';

/** A compact place row for map previews and side lists. */
export function PlaceRow({ place, className }: { place: VenueSummary | HangoutCard; className?: string }) {
  const { t, tn } = useI18n();
  const info = useVenueTypeInfo(place.venueType);
  const href = routes.venue(place.citySlug, place.slug);
  const distance = formatDistance(place.distanceKm);
  const going = 'going' in place ? place.going.count : place.goingThisWeek;
  return (
    <article data-vt-card className={cn('press-within relative flex h-full items-center gap-3 rounded-card bg-raised p-2.5 shadow-raised', className)}>
      <PlaceCover venue={place} sizes="96px" ratio={1} credit="tooltip" className="w-[76px] shrink-0 rounded-control" />
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-subsection leading-snug">
          {href ? (
            <TransitionLink href={href} sharedId={place.id} className="stretched" aria-label={t('cards.viewPlace', { title: place.name })}>
              {place.name}
            </TransitionLink>
          ) : (
            place.name
          )}
        </h3>
        <p className="truncate text-meta text-fg-2">{[info.name, place.locality, distance ? t('cards.away', { distance }) : null].filter(Boolean).join(' · ')}</p>
        {'viewerGoing' in place && place.viewerGoing && place.viewerDate ? (
          <YouAreGoing date={place.viewerDate} className="mb-0 mt-1" />
        ) : going > 0 ? (
          <p className="mt-0.5 flex items-center gap-1 text-caption font-extrabold">
            <Users size={12} aria-hidden="true" />
            {tn('cards.going', going)}
          </p>
        ) : null}
        {place.attribution ? <p className="truncate text-[11px] text-fg-3">{place.attribution}</p> : null}
      </div>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-3 rtl:rotate-180" />
    </article>
  );
}
