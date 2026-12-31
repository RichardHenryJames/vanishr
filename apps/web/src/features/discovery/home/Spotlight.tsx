'use client';

import { formatDistance, type EventCard, type PlaceItem, type Spot } from '@irl/shared';
import { CalendarPlus, Check, Footprints, MapPin, Users } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SaveEventButton, useEventGoing } from '@/components/cards/hooks';
import { eventWhen } from '@/components/cards/EventCard';
import { makePlanHref } from '@/components/cards/goingLogic';
import { useQuickGoing, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { BurstButton } from '@/components/motion/BurstButton';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { useMeta } from '@/components/providers/MetaProvider';
import { StatusBadge } from '@/components/ui/Badge';
import { ApiIcon } from '@/components/ui/Icon';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { todayKey } from '@/lib/dates';
import { routes } from '@/lib/routes';

const glassPill = 'inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-scrim/60 px-2.5 py-1 text-caption font-extrabold text-on-dark backdrop-blur-md';
const planButton = 'press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-meta font-extrabold text-on-accent shadow-raised hover:bg-accent-press';

interface ShellProps {
  image: EventCard['cover'];
  fallback: ReactNode;
  sizes: string;
  priority?: boolean;
  chip: ReactNode;
  action: ReactNode;
  children: ReactNode;
}

/** A full-bleed photo card: the picture is the card, with the words on a soft scrim over its lower half. */
function PhotoShell({ image, fallback, sizes, priority, chip, action, children }: ShellProps) {
  return (
    <article
      data-vt-card
      className="press-within relative isolate h-full w-full overflow-hidden rounded-[22px] bg-sunken shadow-card [&_img]:transition-all [&_img]:duration-500 hover:[&_img]:scale-[1.04]"
    >
      <Img image={image} sizes={sizes} ratio={0} priority={priority} vtCover className="absolute inset-0 h-full w-full" fallback={fallback} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-scrim via-scrim/55 to-transparent" />
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-wrap gap-1.5">{chip}</span>
        <span className="pointer-events-auto relative z-10 shrink-0">{action}</span>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4 text-on-dark">{children}</div>
    </article>
  );
}

const titleClass = (large: boolean) => cn('line-clamp-2 font-extrabold tracking-tight', large ? 'text-[24px] leading-7' : 'text-[17px] leading-[22px]');

/** An event or idea as a photo card. `large` adds the call to action. */
export function EventPhotoCard({ event, sizes, priority, large = false }: { event: EventCard; sizes: string; priority?: boolean; large?: boolean }) {
  const { locale, t, tn } = useI18n();
  const { city } = useMeta();
  const going = useEventGoing(event);
  const href = routes.event(event.citySlug, event.slug);
  const when = eventWhen(event, locale, t('time.dateTba'));
  const place = event.venue?.name ?? event.locationName;
  const distance = formatDistance(event.distanceKm);
  // Ideas are often named after their place; saying it twice (even with other punctuation) adds nothing.
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  const meta = [when, place && plain(place) !== plain(event.title) ? place : null, distance ? t('cards.away', { distance }) : null].filter(Boolean).join(' · ');
  return (
    <PhotoShell
      image={event.cover}
      sizes={sizes}
      priority={priority}
      fallback={<PlaceArt seed={event.id} icon={event.category.icon} color={event.category.color} noIcon className="absolute inset-0" />}
      chip={
        <>
          <span className={cn(glassPill, 'spot-chip')}>
            <ApiIcon name={event.category.icon} size={12} className="shrink-0" />
            <span className="truncate">{event.category.name}</span>
          </span>
          {large && event.confidence === 'suggestion' ? (
            <span className="spot-idea">
              <StatusBadge kind="suggestion" />
            </span>
          ) : null}
          {event.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
        </>
      }
      action={<SaveEventButton event={event} />}
    >
      <h3 className={titleClass(large)}>
        {href ? (
          <TransitionLink href={href} sharedId={event.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewEvent', { title: event.title })}>
            {event.title}
          </TransitionLink>
        ) : (
          event.title
        )}
      </h3>
      {meta ? <p className="truncate text-meta font-semibold opacity-90">{meta}</p> : null}
      {large ? (
        <div className="spot-cta relative z-10 mt-2 flex flex-wrap items-center gap-2">
          <BurstButton
            pressed={going.going}
            onPressedChange={going.request}
            label={going.going ? t('cards.youAreGoing') : t('cards.imGoing')}
            icon={Check}
            idleIcon={Footprints}
            showLabel
            drawOnPress
            surface="glass"
            count={going.count > 0 ? going.count : undefined}
          />
          {event.venue ? (
            <Link prefetch={false} href={makePlanHref(event.venue.id, todayKey(city.timezone))} className={planButton}>
              <CalendarPlus size={18} aria-hidden="true" />
              {t('discovery.home.planIt')}
            </Link>
          ) : null}
        </div>
      ) : going.count > 0 ? (
        <p className="text-caption font-extrabold">{tn('cards.going', going.count)}</p>
      ) : null}
    </PhotoShell>
  );
}

/** A place as a photo card. `large` adds "I'm going" and "Plan it". */
export function PlacePhotoCard({ place, sizes, priority, large = false }: { place: PlaceItem; sizes: string; priority?: boolean; large?: boolean }) {
  const { t, tn } = useI18n();
  const { city } = useMeta();
  const info = useVenueTypeInfo(place.venueType);
  const date = ('viewerDate' in place && place.viewerDate) || todayKey(city.timezone);
  const quick = useQuickGoing(place, date, ('viewerGoing' in place && place.viewerGoing) || false);
  const count = Math.max(0, ('going' in place ? place.going.count : place.goingThisWeek) + quick.delta);
  const href = routes.venue(place.citySlug, place.slug);
  const distance = formatDistance(place.distanceKm);
  const meta = [place.locality, distance ? t('cards.away', { distance }) : null].filter(Boolean).join(' · ');
  const goingButton = (
    <BurstButton
      pressed={quick.going}
      onPressedChange={quick.request}
      label={quick.going ? t('cards.youAreGoing') : t('cards.imGoing')}
      icon={Check}
      idleIcon={Footprints}
      drawOnPress
      surface="glass"
      showLabel={large}
    />
  );
  return (
    <PhotoShell
      image={place.cover}
      sizes={sizes}
      priority={priority}
      fallback={<PlaceArt seed={place.id} icon={info.icon} color={info.color} venueType={place.venueType} className="absolute inset-0" />}
      chip={
        <span className={cn(glassPill, 'spot-chip')}>
          <ApiIcon name={info.icon} size={12} className="shrink-0" />
          <span className="truncate">{info.name}</span>
        </span>
      }
      action={large ? null : goingButton}
    >
      <h3 className={titleClass(large)}>
        {href ? (
          <TransitionLink href={href} sharedId={place.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewPlace', { title: place.name })}>
            {place.name}
          </TransitionLink>
        ) : (
          place.name
        )}
      </h3>
      {meta ? (
        <p className="flex items-center gap-1 truncate text-meta font-semibold opacity-90">
          <MapPin size={13} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{meta}</span>
        </p>
      ) : null}
      {count > 0 ? (
        <p className="flex items-center gap-1 text-caption font-extrabold">
          <Users size={12} aria-hidden="true" />
          {tn('cards.going', count)}
        </p>
      ) : null}
      {large ? (
        <div className="spot-cta relative z-10 mt-2 flex flex-wrap items-center gap-2">
          {goingButton}
          <Link prefetch={false} href={makePlanHref(place.id, date)} className={planButton}>
            <CalendarPlus size={18} aria-hidden="true" />
            {t('discovery.home.planIt')}
          </Link>
        </div>
      ) : null}
    </PhotoShell>
  );
}

/** Desktop grid cells for up to five cards: one large, the rest around it. */
function cell(index: number, count: number): string {
  if (count === 1) return 'md:col-span-4 md:row-span-2';
  if (count === 2 || index === 0) return 'md:col-span-2 md:row-span-2';
  if (count === 3 || (count === 4 && index === 1)) return 'md:col-span-2';
  return '';
}

/** The picture-first opening: swipe on phones, a mosaic on wider screens. */
export function Spotlight({ spots, label }: { spots: Spot[]; label: string }) {
  if (spots.length === 0) return null;
  return (
    <section aria-label={label}>
      <ul className="stagger no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:h-[440px] md:grid-cols-4 md:grid-rows-2 md:overflow-visible md:px-0 md:pb-0">
        {spots.map((spot, i) => {
          const sizes = i === 0 ? '(min-width: 768px) 50vw, 86vw' : '(min-width: 768px) 25vw, 86vw';
          // On phones every card gets the buttons; in the desktop mosaic only the large one does.
          const smallOnDesktop =
            i > 0 && spots.length > 1 ? 'md:[&_.spot-cta]:hidden md:[&_.spot-idea]:hidden md:max-xl:[&_.spot-chip]:hidden md:[&_h3]:text-[17px] md:[&_h3]:leading-[22px]' : '';
          return (
            <li key={spot.key} className={cn('aspect-[4/5] w-[86%] max-w-sm shrink-0 snap-start md:aspect-auto md:h-full md:w-auto md:max-w-none', cell(i, spots.length), smallOnDesktop)}>
              {spot.kind === 'event' ? <EventPhotoCard event={spot.event} sizes={sizes} priority={i === 0} large /> : <PlacePhotoCard place={spot.place} sizes={sizes} priority={i === 0} large />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
