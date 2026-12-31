'use client';

import { dayLabel, formatDistance, formatEventWhen, priceText, type EventCard as EventCardData, type Lang } from '@irl/shared';
import { Check, ChevronRight, Footprints, MapPin } from 'lucide-react';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { BurstButton } from '@/components/motion/BurstButton';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { ApiIcon } from '@/components/ui/Icon';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';
import { friendsLabel } from './labels';
import { SaveEventButton, useEventGoing } from './hooks';

export type EventCardVariant = 'editorial' | 'compact' | 'map';

/** "Today · 7:30 pm", "Sat, 3 Jan · 7:30 pm", or null for undated curated suggestions. In the event's own time zone. */
export function eventWhen(event: Pick<EventCardData, 'startsAt' | 'endsAt' | 'timezone' | 'confidence'>, locale: Lang, dateTba: string, now?: Date): string | null {
  if (!event.startsAt) return event.confidence === 'suggestion' ? null : dateTba;
  const full = formatEventWhen(event.startsAt, event.timezone, locale);
  const [dayPart = '', timePart = ''] = full.split(' · ');
  const relative = dayLabel(event.startsAt, event.timezone, locale, now);
  const isRelative = relative === (locale === 'hi' ? 'आज' : 'Today') || relative === (locale === 'hi' ? 'कल' : 'Tomorrow');
  return `${isRelative ? relative : dayPart} · ${timePart}`;
}

function EventArt({ event, className, noIcon }: { event: EventCardData; className?: string; noIcon?: boolean }) {
  return <PlaceArt seed={event.id} icon={event.category.icon} color={event.category.color} noIcon={noIcon} className={cn('absolute inset-0', className)} />;
}

function EventCover({ event, sizes, ratio, priority, children, className }: { event: EventCardData; sizes: string; ratio: number; priority?: boolean; children?: React.ReactNode; className?: string }) {
  return (
    <Img image={event.cover} sizes={sizes} ratio={ratio} priority={priority} vtCover className={className} fallback={<EventArt event={event} />}>
      {children}
    </Img>
  );
}

function Flags({ event }: { event: EventCardData }) {
  return (
    <>
      {event.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
      {event.confidence === 'suggestion' ? <StatusBadge kind="suggestion" /> : null}
      {event.status === 'cancelled' ? <StatusBadge kind="cancelled" /> : null}
    </>
  );
}

export function SocialProof({ event }: { event: EventCardData }) {
  const { locale, t, tn } = useI18n();
  const friends = friendsLabel(event.friendsGoing, locale, t, tn);
  if (event.friendsGoing.count > 0 && friends) {
    return (
      <span className="flex min-w-0 items-center gap-2 text-caption font-bold text-fg">
        <AvatarStack users={event.friendsGoing.sample} total={event.friendsGoing.count} max={3} size={22} ring="friend" />
        <span className="truncate">{friends}</span>
      </span>
    );
  }
  if (event.goingCount > 0) return <span className="text-caption font-bold text-fg-2">{tn('cards.going', event.goingCount)}</span>;
  if (event.interestedCount > 0) return <span className="text-caption font-bold text-fg-2">{tn('cards.interested', event.interestedCount)}</span>;
  return null;
}

export interface EventCardProps {
  event: EventCardData;
  variant?: EventCardVariant;
  /** The one above-the-fold image of the page: loads eagerly with high priority. */
  priority?: boolean;
  className?: string;
}

/**
 * Event card in three shapes: `editorial` (large cover, used in rails and grids), `compact` (list row) and `map` (preview under a map
 * pin). The whole card is one stretched link to the event; Save sits on top as its own button. The cover morphs into the detail
 * hero through a View Transition.
 */
export function EventCard({ event, variant = 'editorial', priority, className }: EventCardProps) {
  const { locale, t } = useI18n();
  const href = routes.event(event.citySlug, event.slug);
  const when = eventWhen(event, locale, t('time.dateTba'));
  // Ideas are often named after their place; printing the name twice adds nothing.
  const venueName = event.venue?.name ?? event.locationName;
  const place = venueName === event.title ? null : venueName;
  const distance = formatDistance(event.distanceKm);
  const title = href ? (
    <TransitionLink href={href} sharedId={event.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewEvent', { title: event.title })}>
      {event.title}
    </TransitionLink>
  ) : (
    event.title
  );

  if (variant === 'compact' || variant === 'map') {
    const isMap = variant === 'map';
    return (
      <article data-vt-card className={cn('press-within relative flex items-center gap-3 rounded-card bg-raised p-2.5', isMap ? 'shadow-raised' : 'shadow-card', className)}>
        <EventCover event={event} sizes="96px" ratio={1} className="w-[84px] shrink-0 rounded-control sm:w-24" priority={priority} />
        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex flex-wrap items-center gap-1.5">
            <Flags event={event} />
          </div>
          <h3 className="line-clamp-2 text-subsection leading-snug">{title}</h3>
          {when ? <p className="mt-0.5 text-meta text-fg-2">{when}</p> : null}
          <p className="flex items-center gap-1 truncate text-meta text-fg-2">
            {place ? (
              <>
                <MapPin size={13} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{place}</span>
              </>
            ) : null}
            {distance ? <span className="shrink-0 font-bold text-fg">{place ? '· ' : ''}{t('cards.away', { distance })}</span> : null}
          </p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-meta font-extrabold">{priceText(event)}</span>
            <SocialProof event={event} />
          </div>
        </div>
        <div className="relative z-10 self-start">
          <SaveEventButton event={event} surface="solid" />
        </div>
        {isMap ? <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-3" /> : null}
      </article>
    );
  }

  return (
    <article data-vt-card className={cn('press-within relative flex h-full flex-col overflow-hidden rounded-card bg-raised shadow-card', className)}>
      {/* Without a photo of its own the cover is artwork, so it takes less room on phones. */}
      <EventCover
        event={event}
        sizes="(min-width: 1024px) 340px, (min-width: 640px) 45vw, 78vw"
        ratio={event.cover && !event.cover.representative ? 4 / 3 : 0}
        className={event.cover && !event.cover.representative ? undefined : 'aspect-[2/1] sm:aspect-[4/3]'}
        priority={priority}
      >
        <div className="absolute start-3 top-3 flex flex-wrap items-center gap-1.5">
          <Badge tone="inverse" icon={<ApiIcon name={event.category.icon} size={12} />}>{event.category.name}</Badge>
          <Flags event={event} />
        </div>
        <div className="absolute end-2 top-2 z-10">
          <SaveEventButton event={event} />
        </div>
      </EventCover>
      <div className="flex flex-1 flex-col gap-1 p-4">
        {when ? <p className="text-meta font-bold text-fg-2">{when}</p> : null}
        <h3 className="line-clamp-2 text-event-title">{title}</h3>
        <p className="flex items-center gap-1 truncate text-secondary text-fg-2">
          {place ? (
            <>
              <MapPin size={14} aria-hidden="true" className="shrink-0" />
              <span className="truncate">{place}</span>
            </>
          ) : null}
          {distance ? <span className="shrink-0 font-bold text-fg">{place ? '· ' : ''}{t('cards.away', { distance })}</span> : null}
        </p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <span className="text-secondary font-extrabold">{priceText(event)}</span>
          <SocialProof event={event} />
        </div>
      </div>
    </article>
  );
}

/** Picture layer of a hero slide. Fills its parent; the carousel parallaxes it. */
export function EventHeroMedia({ event, priority }: { event: EventCardData; priority?: boolean }) {
  return <Img image={event.cover} sizes="(min-width: 1180px) 1180px, 100vw" ratio={0} priority={priority} vtCover className="absolute inset-0 h-full w-full" fallback={<EventArt event={event} noIcon />} />;
}

/** Content over the hero scrim: badges, title, when, where, price, and the big Save and Going buttons. */
export function EventHeroContent({ event }: { event: EventCardData }) {
  const { locale, t, tn } = useI18n();
  const href = routes.event(event.citySlug, event.slug);
  const when = eventWhen(event, locale, t('time.dateTba'));
  const place = event.venue?.name ?? event.locationName;
  const going = useEventGoing(event);
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="inverse" icon={<ApiIcon name={event.category.icon} size={12} />}>{event.category.name}</Badge>
        <Flags event={event} />
      </div>
      <h2 className="line-clamp-2 max-w-3xl text-headline md:text-display">
        {href ? (
          <TransitionLink href={href} sharedId={event.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewEvent', { title: event.title })}>
            {event.title}
          </TransitionLink>
        ) : (
          event.title
        )}
      </h2>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta font-semibold opacity-90">
        {when ? <span>{when}</span> : null}
        {place ? <span className="flex items-center gap-1"><MapPin size={13} aria-hidden="true" />{place}</span> : null}
        <span className="font-extrabold">{priceText(event)}</span>
      </p>
      <div className="relative z-10 flex flex-wrap items-center gap-2">
        <SaveEventButton event={event} />
        <BurstButton
          pressed={going.going}
          onPressedChange={going.request}
          label={going.going ? t('cards.youAreGoing') : t('cards.imGoing')}
          icon={Check}
          idleIcon={Footprints}
          showLabel
          drawOnPress
          surface="glass"
          size="lg"
          count={going.count > 0 ? going.count : undefined}
        />
        {event.goingCount > 0 ? <span className="sr-only">{tn('cards.going', event.goingCount)}</span> : null}
      </div>
    </>
  );
}
