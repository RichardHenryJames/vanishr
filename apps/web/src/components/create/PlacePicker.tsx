'use client';

import type { HangoutCard, VenueSummary } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { PlaceCover, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { cityDisplayName, useCity } from '@/components/providers/MetaProvider';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { TextInput } from '@/components/ui/Form';
import { PageHeader } from '@/components/ui/PageHeader';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { NAV } from '@/lib/routes';
import { createHref } from '@/components/shell/create-actions';

function useDebounced(value: string, ms: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

function PlaceRow({ venue }: { venue: VenueSummary }) {
  const info = useVenueTypeInfo(venue.venueType);
  return (
    <Link href={`${createHref('going')}&venue=${encodeURIComponent(venue.id)}`} className="press flex min-h-20 items-center gap-3 rounded-card bg-raised p-2.5 shadow-card hover:bg-sunken">
      <PlaceCover venue={venue} sizes="64px" ratio={1} className="w-16 shrink-0 rounded-control" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-extrabold">{venue.name}</span>
        <span className="block truncate text-secondary text-fg-2">{[info.name, venue.locality].filter(Boolean).join(' · ')}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-3 rtl:rotate-180" />
    </Link>
  );
}

/** First step of "I'm going": find the place. Popular places show before anything is typed. */
export function PlacePicker({ popular, missing }: { popular: HangoutCard[]; missing?: boolean }) {
  const { t, locale } = useI18n();
  const { city } = useCity();
  const id = useId();
  const [value, setValue] = useState('');
  const q = useDebounced(value.trim(), 250);
  const search = useQuery({
    queryKey: ['place-picker', city.slug, q],
    queryFn: () => browserApi().venues.list({ city: city.slug, q }),
    enabled: q.length >= 2,
    staleTime: 60_000,
  });
  const searching = q.length >= 2;
  const places: VenueSummary[] = searching ? (search.data?.items ?? []) : popular;

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={NAV.create} className="press -ms-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-meta font-extrabold text-fg-2 hover:bg-sunken hover:text-fg">
        <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
        {t('create.backToCreate')}
      </Link>
      <PageHeader title={t('create.goingTitle')} subtitle={t('create.goingBody')} />
      {missing ? <p className="mb-3 text-secondary text-danger">{t('states.notFoundTitle')}</p> : null}
      <div className="relative mb-5">
        <label htmlFor={id} className="sr-only">
          {t('create.placeSearch', { city: cityDisplayName(city, locale) })}
        </label>
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-fg-3" />
        <TextInput id={id} type="search" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('create.placeSearch', { city: cityDisplayName(city, locale) })} className="ps-11" />
      </div>
      <h2 className="mb-2 text-subsection">{searching ? t('create.placeResults') : t('explore.sort.popular')}</h2>
      <div aria-live="polite">
        {searching && search.isPending ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-20 rounded-card" />
            ))}
          </div>
        ) : searching && search.isError ? (
          <ErrorState compact onRetry={() => void search.refetch()} />
        ) : places.length === 0 ? (
          <EmptyState compact title={searching ? t('create.noPlaces', { query: q }) : t('explore.noHangouts')} body={t('explore.noHangoutsBody')} />
        ) : (
          <ul className="stagger flex flex-col gap-3">
            {places.map((p) => (
              <li key={p.id}>
                <PlaceRow venue={p} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
