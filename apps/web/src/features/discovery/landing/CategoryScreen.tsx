'use client';

import type { City, HangoutCard as HangoutData } from '@irl/shared';
import Link from 'next/link';
import { HangoutCard } from '@/components/cards/PlaceCards';
import { Rail } from '@/components/motion/Rail';
import { useCityOptions, useMeta } from '@/components/providers/MetaProvider';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { prefersDarkText } from '@/lib/color';
import { categoryIntro, categoryTitle } from '../content/landing';
import { cityLabel } from '../content/names';
import type { DiscoveryFilters } from '../filters';
import { Breadcrumbs, type Crumb } from '../shared/Breadcrumbs';
import { EventResults, useEventResults, type EventsInitial } from '../shared/EventResults';

interface CategoryScreenProps {
  city: City;
  categoryId: string;
  initial: EventsInitial;
  places: HangoutData[];
  breadcrumbs: Crumb[];
}

/** A category landing page for one city: its own copy, the upcoming events, places that fit and the other categories. */
export function CategoryScreen({ city, categoryId, initial, places, breadcrumbs }: CategoryScreenProps) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const options = useCityOptions(city.slug);
  const filters: DiscoveryFilters = { category: categoryId };
  const events = useEventResults(city.slug, city.timezone, filters, initial);
  const category = meta.categories.find((c) => c.id === categoryId);
  const name = category?.names[locale] ?? categoryId;
  const cityName = cityLabel(city, locale);
  const title = t('discovery.events.categoryTitle', { category: categoryTitle(categoryId, locale, name), city: cityName });
  const color = category?.color ?? '#8D75FF';

  return (
    <div className="flex flex-col gap-8">
      <header>
        <Breadcrumbs items={breadcrumbs} label={t('discovery.city.breadcrumbs')} />
        <div className="relative isolate overflow-hidden rounded-xl p-6 md:p-10" style={{ background: `linear-gradient(135deg, color-mix(in oklab, ${color} 28%, var(--color-raised)), var(--color-raised))` }}>
          <span aria-hidden="true" className="absolute -end-8 -top-8 -z-10 opacity-15 rtl:-scale-x-100">
            <ApiIcon name={category?.icon} size={220} strokeWidth={1.2} />
          </span>
          <span aria-hidden="true" className={cn('float-slow mb-4 flex h-14 w-14 items-center justify-center rounded-full shadow-raised', prefersDarkText(color) ? 'text-on-accent' : 'text-on-dark')} style={{ backgroundColor: color }}>
            <ApiIcon name={category?.icon} size={26} />
          </span>
          <h1 className="max-w-2xl text-headline md:text-display">{title}</h1>
          <p className="mt-2 max-w-xl text-body text-fg-2">{categoryIntro(categoryId, locale, cityName, name)}</p>
        </div>
      </header>

      <section aria-labelledby="category-events">
        <div id="category-events">
          <SectionHeader title={t('discovery.category.events')} seeAllHref={`/${city.slug}/events`} seeAllLabel={t('discovery.city.eventsCta')} />
        </div>
        <EventResults
          query={events}
          empty={<EmptyState compact art="no-events" title={t('discovery.category.noEvents')} body={t('discovery.category.noEventsBody')} action={<LinkButton href={`/${city.slug}/places`}>{t('discovery.city.placesCta')}</LinkButton>} />}
        />
      </section>

      {places.length > 0 ? (
        <section>
          <SectionHeader title={t('discovery.category.places')} subtitle={cityName} seeAllHref={`/${city.slug}/places`} seeAllLabel={t('discovery.category.allPlaces', { city: cityName })} />
          <Rail label={t('discovery.category.places')} itemClassName="w-[72%] max-w-[300px] sm:w-[280px]">
            {places.map((p) => (
              <HangoutCard key={p.id} hangout={p} />
            ))}
          </Rail>
        </section>
      ) : null}

      <section>
        <SectionHeader title={t('discovery.category.more', { city: cityName })} />
        <ul className="stagger flex flex-wrap gap-2">
          {options.categories
            .filter((c) => c.id !== categoryId)
            .map((c) => (
              <li key={c.id}>
                <Link href={`/${city.slug}/events/c/${c.id}`} className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-raised px-4 text-meta font-extrabold shadow-card hover:bg-sunken">
                  <ApiIcon name={c.icon} size={16} />
                  {c.names[locale]}
                </Link>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}
