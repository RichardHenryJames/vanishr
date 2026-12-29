'use client';

import { formatDistance, type GoingPlan, type HangoutCard as HangoutData, type VenueSummary } from '@irl/shared';
import { Check, Footprints, MapPin, Navigation } from 'lucide-react';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { BurstButton } from '@/components/motion/BurstButton';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { TransitionLink } from '@/components/motion/ViewTransition';
import { useAuthGate } from '@/components/auth/AuthGate';
import { StatusBadge } from '@/components/ui/Badge';
import { ApiIcon } from '@/components/ui/Icon';
import { useToast } from '@/components/ui/Toast';
import { useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { dayInSentence, dayPhrase as phrase, todayKey } from '@/lib/dates';
import { useOptimisticToggle } from '@/lib/hooks/useOptimisticToggle';
import { routes } from '@/lib/routes';
import { friendsLabel } from './labels';

/** Name, icon and colour of a venue type (`cafe`, `park`...) in the active language, from `/v1/meta`. */
export function useVenueTypeInfo(typeId: string) {
  const { venueType, category } = useMeta();
  const local = useLocalName();
  const type = venueType(typeId);
  const cat = type?.categoryId ? category(type.categoryId) : undefined;
  return { name: local(type?.names), icon: type?.icon ?? 'map-pin', color: cat?.color ?? null };
}

/** Photo when the place has one, otherwise the deterministic branded art for its type. Always carries the required credit. */
export function PlaceCover({ venue, sizes, ratio, priority, className, credit = 'overlay', children }: { venue: VenueSummary; sizes: string; ratio: number; priority?: boolean; className?: string; credit?: 'overlay' | 'tooltip'; children?: React.ReactNode }) {
  const info = useVenueTypeInfo(venue.venueType);
  return (
    <Img
      image={venue.cover}
      sizes={sizes}
      ratio={ratio}
      priority={priority}
      vtCover
      credit={credit}
      className={className}
      fallback={<PlaceArt seed={venue.id} icon={info.icon} color={info.color} venueType={venue.venueType} className="absolute inset-0" />}
    >
      {children}
    </Img>
  );
}

function Attribution({ text }: { text: string | null }) {
  return text ? <p className="mt-1.5 truncate text-[11px] font-medium leading-tight text-fg-3">{text}</p> : null;
}

function TypeChip({ typeId }: { typeId: string }) {
  const info = useVenueTypeInfo(typeId);
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-scrim px-2 py-0.5 text-caption font-extrabold text-on-dark backdrop-blur-sm">
      <ApiIcon name={info.icon} size={12} />
      {info.name}
    </span>
  );
}

function DistanceChip({ km }: { km: number | null }) {
  const { t } = useI18n();
  const label = formatDistance(km);
  if (!label) return null;
  return (
    <span className="absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-full bg-scrim px-2 py-0.5 text-caption font-extrabold text-on-dark backdrop-blur-sm">
      <Navigation size={11} aria-hidden="true" />
      {t('cards.away', { distance: label })}
    </span>
  );
}

/** Quick "I'm going" for a place on one day. Optimistic; signed-out taps open the sign-in dialog; visibility follows the user's default. */
function useQuickGoing(venue: Pick<VenueSummary, 'id'>, date: string, initial: boolean) {
  const { t, locale } = useI18n();
  const gate = useAuthGate();
  const toast = useToast();
  const { city } = useMeta();
  const toggle = useOptimisticToggle({
    initial,
    commit: (next) => (next ? browserApi().venues.setGoing(venue.id, { date }) : browserApi().venues.clearGoing(venue.id, date)),
    errorMessage: t('going.errorToast'),
    onCommitted: (next) => {
      track(next ? 'going_set' : 'going_cleared', { entityType: 'venue', entityId: venue.id, surface: 'hangout_card' });
      const day = dayInSentence(date, city.timezone, locale, { today: t('going.today'), tomorrow: t('going.tomorrow'), onDay: (d) => t('going.onDay', { date: d }) });
      toast({ tone: 'success', title: next ? t('going.savedToast', { date: day.on }) : t('going.clearedToast', { date: day.plain }) });
    },
  });
  return {
    going: toggle.value,
    delta: toggle.delta,
    request: (next: boolean) => {
      if (!gate.require(t('going.signInPrompt'))) return;
      void toggle.set(next);
    },
  };
}

/** "You're going · Saturday, 3 Jan": the signed-in visitor's own plan, on cards and rows. */
export function YouAreGoing({ date, className }: { date: string; className?: string }) {
  const { locale, t } = useI18n();
  const { city } = useMeta();
  const when = phrase(date, city.timezone, locale, { today: t('time.today'), tomorrow: t('time.tomorrow') });
  return (
    <span className={cn('pop mb-1 flex w-fit max-w-full items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-caption font-extrabold text-on-accent', className)}>
      <Check size={12} strokeWidth={3} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{t('discovery.places.youGoingOn', { date: when })}</span>
    </span>
  );
}

export function HangoutCard({ hangout, priority, className }: { hangout: HangoutData; priority?: boolean; className?: string }) {
  const { locale, t, tn } = useI18n();
  const { city } = useMeta();
  const date = hangout.viewerDate ?? hangout.going.date ?? todayKey(city.timezone);
  const quick = useQuickGoing(hangout, date, hangout.viewerGoing ?? false);
  const href = routes.venue(hangout.citySlug, hangout.slug);
  const friends = friendsLabel(hangout.going.friends, locale, t, tn);
  const count = Math.max(0, hangout.going.count + quick.delta);
  const title = href ? (
    <TransitionLink href={href} sharedId={hangout.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewPlace', { title: hangout.name })}>
      {hangout.name}
    </TransitionLink>
  ) : (
    hangout.name
  );
  return (
    <article data-vt-card className={cn('press-within relative flex h-full flex-col overflow-hidden rounded-card bg-raised shadow-card', className)}>
      <PlaceCover venue={hangout} sizes="(min-width: 1024px) 300px, (min-width: 640px) 45vw, 72vw" ratio={4 / 3} priority={priority}>
        <div className="absolute start-2 top-2 flex flex-wrap gap-1.5">
          <TypeChip typeId={hangout.venueType} />
          {hangout.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
        </div>
        <DistanceChip km={hangout.distanceKm} />
      </PlaceCover>
      <div className="flex flex-1 flex-col gap-1 p-4 pb-3">
        <h3 className="line-clamp-2 text-event-title">{title}</h3>
        {hangout.locality ? (
          <p className="flex items-center gap-1 truncate text-secondary text-fg-2">
            <MapPin size={14} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{hangout.locality}</span>
          </p>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <div className="min-w-0 text-caption font-bold">
            {quick.going ? <YouAreGoing date={date} /> : null}
            {hangout.going.friends.count > 0 && friends ? (
              <span className="flex items-center gap-2">
                <AvatarStack users={hangout.going.friends.sample} total={hangout.going.friends.count} max={3} size={22} ring="friend" />
                <span className="truncate">{friends}</span>
              </span>
            ) : count > 0 ? (
              <span className="text-fg-2">{tn('cards.going', count)}</span>
            ) : (
              <span className="text-fg-3">{t('cards.nobodyGoing')}</span>
            )}
          </div>
          <div className="relative z-10 shrink-0">
            <BurstButton pressed={quick.going} onPressedChange={quick.request} label={quick.going ? t('cards.youAreGoing') : t('cards.imGoing')} icon={Check} idleIcon={Footprints} drawOnPress size="md" />
          </div>
        </div>
        <Attribution text={hangout.attribution} />
      </div>
    </article>
  );
}

export function VenueCard({ venue, priority, className }: { venue: VenueSummary; priority?: boolean; className?: string }) {
  const { t, tn } = useI18n();
  const href = routes.venue(venue.citySlug, venue.slug);
  const title = href ? (
    <TransitionLink href={href} sharedId={venue.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewPlace', { title: venue.name })}>
      {venue.name}
    </TransitionLink>
  ) : (
    venue.name
  );
  return (
    <article data-vt-card className={cn('press-within relative flex h-full flex-col overflow-hidden rounded-card bg-raised shadow-card', className)}>
      <PlaceCover venue={venue} sizes="(min-width: 1024px) 300px, (min-width: 640px) 45vw, 72vw" ratio={3 / 2} priority={priority}>
        <div className="absolute start-2 top-2 flex flex-wrap gap-1.5">
          <TypeChip typeId={venue.venueType} />
          {venue.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
        </div>
        <DistanceChip km={venue.distanceKm} />
      </PlaceCover>
      <div className="flex flex-1 flex-col gap-1 p-4 pb-3">
        <h3 className="line-clamp-2 text-event-title">{title}</h3>
        {venue.locality ? (
          <p className="flex items-center gap-1 truncate text-secondary text-fg-2">
            <MapPin size={14} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{venue.locality}</span>
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-caption font-bold text-fg-2">
          {venue.upcomingCount > 0 ? <span>{tn('cards.upcoming', venue.upcomingCount)}</span> : null}
          {venue.goingThisWeek > 0 ? <span className="text-fg">{tn('cards.goingThisWeek', venue.goingThisWeek)}</span> : null}
        </div>
        <Attribution text={venue.attribution} />
      </div>
    </article>
  );
}

/** A place the viewer plans to visit (home `going` section, profile): the place, the day, and friends going the same day. */
export function GoingPlanCard({ plan, className }: { plan: GoingPlan; className?: string }) {
  const { locale, t, tn } = useI18n();
  const { city } = useMeta();
  const venue = plan.venue;
  const href = routes.venue(venue.citySlug, venue.slug);
  const when = phrase(plan.entry.date, city.timezone, locale, { today: t('time.today'), tomorrow: t('time.tomorrow') });
  const title = href ? (
    <TransitionLink href={href} sharedId={venue.id} className="stretched focus-visible:outline-offset-4" aria-label={t('cards.viewPlace', { title: venue.name })}>
      {venue.name}
    </TransitionLink>
  ) : (
    venue.name
  );
  return (
    <article data-vt-card className={cn('press-within relative flex h-full flex-col overflow-hidden rounded-card bg-raised shadow-card', className)}>
      <PlaceCover venue={venue} sizes="(min-width: 1024px) 300px, 72vw" ratio={16 / 9}>
        <div className="absolute start-2 top-2 flex flex-wrap gap-1.5">
          <TypeChip typeId={venue.venueType} />
        </div>
        <span className="absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-caption font-extrabold text-on-accent">
          <Check size={12} strokeWidth={3} aria-hidden="true" />
          {when}
        </span>
      </PlaceCover>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="line-clamp-1 text-event-title">{title}</h3>
        <p className="text-secondary text-fg-2">{t('going.visibleTo', { who: t(`going.visibility.${plan.entry.visibility}`) })}</p>
        {plan.overlap.count > 0 ? (
          <p className="mt-auto flex items-center gap-2 pt-2 text-caption font-bold">
            <AvatarStack users={plan.overlap.sample} total={plan.overlap.count} max={3} size={22} ring="friend" />
            {tn('profile.goingOverlap', plan.overlap.count)}
          </p>
        ) : null}
        <Attribution text={venue.attribution} />
      </div>
    </article>
  );
}
