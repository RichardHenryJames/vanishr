'use client';

import { formatEventWhen, type EventCard, type VenueSummary } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus, Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { PlaceCover, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Sheet } from '@/components/motion/Sheet';
import { useCity } from '@/components/providers/MetaProvider';
import { ErrorState } from '@/components/ui/EmptyState';
import { TextInput } from '@/components/ui/Form';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';

export function useDebounced(value: string, ms = 250): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export type Picked = { type: 'event'; event: EventCard } | { type: 'venue'; venue: VenueSummary };

export interface EntitySearchProps {
  /** City whose events and places are searched. Defaults to the chosen city. */
  citySlug?: string;
  kinds?: ('event' | 'venue')[];
  onPick: (picked: Picked) => void;
  /** Ids already chosen (hidden from results). */
  exclude?: string[];
}

function VenueResult({ venue, onPick }: { venue: VenueSummary; onPick: () => void }) {
  const info = useVenueTypeInfo(venue.venueType);
  return (
    <button type="button" onClick={onPick} className="press flex min-h-16 w-full items-center gap-3 rounded-card p-2 text-start hover:bg-sunken">
      <PlaceCover venue={venue} sizes="56px" ratio={1} className="w-14 shrink-0 rounded-control" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-extrabold">{venue.name}</span>
        <span className="block truncate text-caption text-fg-2">{[info.name, venue.locality].filter(Boolean).join(' · ')}</span>
      </span>
      <Plus size={18} aria-hidden="true" className="shrink-0" />
    </button>
  );
}

function EventResult({ event, onPick }: { event: EventCard; onPick: () => void }) {
  const { locale } = useI18n();
  return (
    <button type="button" onClick={onPick} className="press flex min-h-16 w-full items-center gap-3 rounded-card p-2 text-start hover:bg-sunken">
      <Img image={event.cover} sizes="56px" ratio={1} credit="none" className="w-14 shrink-0 rounded-control" fallback={<PlaceArt seed={event.id} icon={event.category.icon} color={event.category.color} className="absolute inset-0" />} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-extrabold">{event.title}</span>
        <span className="flex items-center gap-1 truncate text-caption text-fg-2">
          <CalendarDays size={12} aria-hidden="true" />
          {formatEventWhen(event.startsAt, event.timezone, locale)}
        </span>
      </span>
      <Plus size={18} aria-hidden="true" className="shrink-0" />
    </button>
  );
}

/** Search events and places (popular ones before typing). Used for plan options, community events and featured picks. */
export function EntitySearch({ citySlug, kinds = ['event', 'venue'], onPick, exclude = [] }: EntitySearchProps) {
  const { t } = useI18n();
  const { city } = useCity();
  const slug = citySlug ?? city.slug;
  const id = useId();
  const [value, setValue] = useState('');
  const q = useDebounced(value.trim());
  const searching = q.length >= 2;
  const wantEvents = kinds.includes('event');
  const wantVenues = kinds.includes('venue');

  const events = useQuery({
    queryKey: ['entity-search', 'events', slug, searching ? q : ''],
    queryFn: () => browserApi().events.list(searching ? { city: slug, q, limit: 8 } : { city: slug, sort: 'popular', limit: 5 }),
    enabled: wantEvents,
    staleTime: 60_000,
  });
  const venues = useQuery({
    queryKey: ['entity-search', 'venues', slug, searching ? q : ''],
    queryFn: () => (searching ? browserApi().venues.list({ city: slug, q }) : browserApi().hangouts.list({ city: slug, sort: 'popular', limit: 6 })),
    enabled: wantVenues,
    staleTime: 60_000,
  });

  const eventItems = (events.data?.items ?? []).filter((e) => !exclude.includes(e.id));
  const venueItems: VenueSummary[] = (venues.data?.items ?? []).filter((v) => !exclude.includes(v.id));
  const loading = (wantEvents && events.isPending) || (wantVenues && venues.isPending);
  const failed = (wantEvents && events.isError) || (wantVenues && venues.isError);
  const label = wantVenues ? t('social.search.placeholder') : t('social.search.eventPlaceholder');

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-fg-3" />
        <TextInput id={id} type="search" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder={label} className="ps-11" />
      </div>
      {value.trim().length === 1 ? <p className="text-caption text-fg-2">{t('social.search.hint')}</p> : null}
      <div aria-live="polite" className="flex flex-col gap-3">
        {loading ? (
          [0, 1, 2].map((i) => <div key={i} className="skeleton h-16 rounded-card" />)
        ) : failed ? (
          <ErrorState
            compact
            onRetry={() => {
              void events.refetch();
              void venues.refetch();
            }}
          />
        ) : eventItems.length + venueItems.length === 0 ? (
          <p className="py-4 text-center text-secondary text-fg-2">{t('social.search.none')}</p>
        ) : (
          <>
            {wantEvents && eventItems.length > 0 ? (
              <div>
                <h3 className="text-caption font-extrabold uppercase tracking-wide text-fg-3">{t('social.search.events')}</h3>
                <ul>
                  {eventItems.map((event) => (
                    <li key={event.id}>
                      <EventResult event={event} onPick={() => onPick({ type: 'event', event })} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {wantVenues && venueItems.length > 0 ? (
              <div>
                <h3 className="text-caption font-extrabold uppercase tracking-wide text-fg-3">{t('social.search.places')}</h3>
                <ul>
                  {venueItems.map((venue) => (
                    <li key={venue.id}>
                      <VenueResult venue={venue} onPick={() => onPick({ type: 'venue', venue })} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export function EntityPickerSheet({ open, onClose, title, ...props }: EntitySearchProps & { open: boolean; onClose: () => void; title: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={title} snapPoints={[0.85]}>
      {open ? <EntitySearch {...props} /> : null}
    </Sheet>
  );
}
