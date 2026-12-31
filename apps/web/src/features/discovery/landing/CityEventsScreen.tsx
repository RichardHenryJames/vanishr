'use client';

import type { City } from '@irl/shared';
import { Map as MapIcon } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useI18n } from '@/i18n/client';
import { cityLabel } from '../content/names';
import { filtersHref, parseFilters, type DiscoveryFilters } from '../filters';
import { Breadcrumbs, type Crumb } from '../shared/Breadcrumbs';
import { replaceUrl } from '../shared/client';
import { EventResults, useEventResults, type EventsInitial } from '../shared/EventResults';
import { FilterBar } from '../shared/FilterBar';
import { PlacesMeanwhile } from '../shared/PlacesMeanwhile';
import { eventsTitle } from './title';

/** `/[city]/events`: every upcoming event in a city, filtered in place. */
export function CityEventsScreen({ city, initial, breadcrumbs }: { city: City; initial: EventsInitial; breadcrumbs: Crumb[] }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const search = useSearchParams();
  const categoryIds = useMemo(() => meta.categories.map((c) => c.id), [meta.categories]);
  const filters = parseFilters(new URLSearchParams(search.toString()), categoryIds);
  const events = useEventResults(city.slug, city.timezone, filters, initial);
  const name = cityLabel(city, locale);
  const category = meta.categories.find((c) => c.id === filters.category);
  const title = eventsTitle(filters, name, category ? category.names[locale] : null, t);
  const go = (next: DiscoveryFilters) => replaceUrl(filtersHref(`/${city.slug}/events`, next));
  const noMatch = (
    <EmptyState
      art="no-events"
      title={t('discovery.events.none')}
      body={t('discovery.events.noneBody')}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Link href={`/${city.slug}/events`} replace className="press inline-flex min-h-11 items-center rounded-control bg-raised px-5 text-button font-bold shadow-card">
            {t('discovery.filters.clearAll')}
          </Link>
          <LinkButton href={`/${city.slug}/places`}>{t('discovery.city.placesCta')}</LinkButton>
        </div>
      }
    />
  );
  const browsing = Object.keys(filters).every((k) => k === 'category');

  return (
    <div className="flex flex-col gap-5">
      <header>
        <Breadcrumbs items={breadcrumbs} label={t('discovery.city.breadcrumbs')} />
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-headline md:text-display">{title}</h1>
            <p className="mt-1 hidden text-body text-fg-2 sm:block">{t('discovery.events.subtitle')}</p>
          </div>
          <Link href={filtersHref('/map', filters)} aria-label={t('discovery.city.mapCta')} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised shadow-card sm:hidden">
            <MapIcon size={20} aria-hidden="true" />
          </Link>
          <div className="hidden shrink-0 sm:block">
            <LinkButton href={filtersHref('/map', filters)} variant="secondary">
              {t('discovery.city.mapCta')}
            </LinkButton>
          </div>
        </div>
      </header>
      <FilterBar filters={filters} onChange={go} citySlug={city.slug} timezone={city.timezone} currency={city.currency} />
      <EventResults query={events} empty={browsing ? <PlacesMeanwhile city={city.slug} category={filters.category} fallback={noMatch} /> : noMatch} />
    </div>
  );
}
