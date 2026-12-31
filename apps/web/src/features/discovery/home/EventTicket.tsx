'use client';

import { formatEventWhen, priceText, type EventCard } from '@irl/shared';
import { Check, Footprints } from 'lucide-react';
import { SocialProof } from '@/components/cards/EventCard';
import { useEventGoing } from '@/components/cards/hooks';
import { BurstButton } from '@/components/motion/BurstButton';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { StatusBadge } from '@/components/ui/Badge';
import { useI18n } from '@/i18n/client';
import { dayParts, todayKey } from '@/lib/dates';
import { routes } from '@/lib/routes';

/** A dated event as a ticket: the date is the picture, so it looks right with or without a photo. */
export function EventTicket({ event }: { event: EventCard }) {
  const { locale, t } = useI18n();
  const going = useEventGoing(event);
  const href = routes.event(event.citySlug, event.slug);
  const day = dayParts(todayKey(event.timezone, new Date(event.startsAt!)), locale);
  const time = formatEventWhen(event.startsAt!, event.timezone, locale).split(' · ')[1];
  const place = event.venue?.name ?? event.locationName;
  return (
    <article data-vt-card className="press-within relative flex h-full items-center gap-3 rounded-[20px] bg-raised p-3 shadow-card">
      <div
        className="flex h-[72px] w-[60px] shrink-0 flex-col items-center justify-center rounded-2xl leading-none"
        style={{ background: `color-mix(in oklab, ${event.category.color} 20%, var(--irl-surface-raised))` }}
      >
        <span className="text-label">{day.month}</span>
        <span className="tabular py-0.5 text-[24px] font-extrabold leading-7">{day.day}</span>
        <span className="text-caption font-bold text-fg-2">{day.weekday}</span>
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-1 text-[16px] font-extrabold leading-6">
          {href ? (
            <TransitionLink href={href} sharedId={event.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewEvent', { title: event.title })}>
              {event.title}
            </TransitionLink>
          ) : (
            event.title
          )}
        </h3>
        <p className="truncate text-meta text-fg-2">{[time, place].filter(Boolean).join(' · ')}</p>
        <div className="mt-1 flex min-w-0 items-center gap-2">
          {event.status === 'cancelled' ? <StatusBadge kind="cancelled" /> : <span className="shrink-0 rounded-full bg-sunken px-2 py-0.5 text-caption font-extrabold">{priceText(event)}</span>}
          {event.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
          <SocialProof event={event} />
        </div>
      </div>
      <div className="relative z-10 shrink-0">
        <BurstButton pressed={going.going} onPressedChange={going.request} label={going.going ? t('cards.youAreGoing') : t('cards.imGoing')} icon={Check} idleIcon={Footprints} drawOnPress />
      </div>
    </article>
  );
}
