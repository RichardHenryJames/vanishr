'use client';

import { formatDistance, hasRealPhoto, type ListTab, type PlaceItem } from '@irl/shared';
import { Check, Footprints } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useQuickGoing, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { BurstButton } from '@/components/motion/BurstButton';
import { Img } from '@/components/motion/Img';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { useMeta } from '@/components/providers/MetaProvider';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { todayKey } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { seeAllHref } from './links';

/** One place in a list: a small photo when there is a real one, otherwise a soft tile in the colour of its kind. */
function PlaceListRow({ place }: { place: PlaceItem }) {
  const { t, tn } = useI18n();
  const { city } = useMeta();
  const info = useVenueTypeInfo(place.venueType);
  const date = ('viewerDate' in place && place.viewerDate) || todayKey(city.timezone);
  const quick = useQuickGoing(place, date, ('viewerGoing' in place && place.viewerGoing) || false);
  const count = Math.max(0, ('going' in place ? place.going.count : place.goingThisWeek) + quick.delta);
  const href = routes.venue(place.citySlug, place.slug);
  const distance = formatDistance(place.distanceKm);
  const color = info.color ?? 'var(--irl-violet)';
  return (
    <li className="press-within relative flex items-center gap-3 p-3 md:rounded-[20px] md:bg-raised md:shadow-card">
      {hasRealPhoto(place.cover) ? (
        <Img image={place.cover} sizes="56px" ratio={1} className="h-14 w-14 shrink-0 rounded-2xl" />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
          style={{ background: `color-mix(in oklab, ${color} 20%, var(--irl-surface-raised))`, color: `color-mix(in oklab, ${color} 65%, var(--irl-text))` }}
        >
          <ApiIcon name={info.icon} size={24} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[15px] font-extrabold leading-5">
          {href ? (
            <TransitionLink href={href} sharedId={place.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewPlace', { title: place.name })}>
              {place.name}
            </TransitionLink>
          ) : (
            place.name
          )}
        </h3>
        <p className="truncate text-meta text-fg-2">{[info.name, place.locality, distance ? t('cards.away', { distance }) : null].filter(Boolean).join(' · ')}</p>
        {count > 0 ? <p className="text-caption font-extrabold">{tn('cards.going', count)}</p> : null}
      </div>
      <div className="relative z-10 shrink-0">
        <BurstButton pressed={quick.going} onPressedChange={quick.request} label={quick.going ? t('cards.youAreGoing') : t('cards.imGoing')} icon={Check} idleIcon={Footprints} drawOnPress />
      </div>
    </li>
  );
}

export function PlaceRows({ places, label }: { places: PlaceItem[]; label: string }) {
  return (
    <ul aria-label={label} className="divide-y divide-line/60 overflow-hidden rounded-[20px] bg-raised shadow-card md:grid md:grid-cols-2 md:gap-3 md:divide-y-0 md:overflow-visible md:rounded-none md:bg-transparent md:shadow-none">
      {places.map((place) => (
        <PlaceListRow key={place.id} place={place} />
      ))}
    </ul>
  );
}

/** Kinds of places without photos of their own, one short list at a time, so the page stays short. */
export function TabbedPlaces({ tabs }: { tabs: ListTab[] }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.min(active, tabs.length - 1);
  const tab = tabs[index];
  if (!tab) return null;

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    setActive(next);
    buttons.current[next]?.focus();
  };

  return (
    <section>
      <SectionHeader title={tabs.length > 1 ? t('discovery.home.placesToTry') : tab.title} seeAllHref={seeAllHref(tab.seeAll)} seeAllLabel={t('common.seeAll')} />
      {tabs.length > 1 ? (
        <div role="tablist" aria-label={t('discovery.home.placesToTry')} onKeyDown={onKeyDown} className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {tabs.map((x, i) => (
            <button
              key={x.id}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`places-tab-${x.id}`}
              aria-selected={i === index}
              aria-controls="places-panel"
              tabIndex={i === index ? 0 : -1}
              onClick={() => setActive(i)}
              className={cn('press min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-meta font-extrabold', i === index ? 'bg-inverse text-inverse-fg' : 'bg-raised text-fg-2 shadow-card hover:bg-sunken')}
            >
              {x.title}
            </button>
          ))}
        </div>
      ) : null}
      <div id="places-panel" role={tabs.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tabs.length > 1 ? `places-tab-${tab.id}` : undefined} key={tab.id} className="reveal">
        <PlaceRows places={tab.places} label={tab.title} />
      </div>
    </section>
  );
}
