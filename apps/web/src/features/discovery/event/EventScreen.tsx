'use client';

import { formatDistance, formatEventWhen, priceText, type EventCard as EventCardData, type EventDetail } from '@irl/shared';
import { BadgeCheck, CalendarClock, CalendarPlus, Check, Clock3, ExternalLink, Footprints, MapPin, Navigation, Sparkles, Star, Ticket } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { SaveEventButton } from '@/components/cards/hooks';
import { friendsLabel } from '@/components/cards/labels';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { BurstButton } from '@/components/motion/BurstButton';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { dayPhrase, todayKey } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { safeExternalUrl } from '@/lib/seo';
import { directionsHref, mapHref, MiniMap } from '../map/MiniMap';
import { BackButton } from '../shared/BackButton';
import { Breadcrumbs, type Crumb } from '../shared/Breadcrumbs';
import { Gallery, galleryImages } from '../shared/Gallery';
import { ReadMore } from '../shared/ReadMore';
import { ReportButton } from '../shared/ReportButton';
import { ShareButton } from '../shared/ShareButton';
import { Attendees } from './Attendees';
import { Comments } from './Comments';
import { googleCalendarUrl } from './ics';
import { eventTiming } from './timing';
import { useAttendance } from './useAttendance';

const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

const COMMENTABLE = new Set(['published', 'completed', 'cancelled']);

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-sunken">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-label text-fg-3">{label}</dt>
        <dd className="text-body font-bold">{children}</dd>
      </div>
    </div>
  );
}

function CalendarMenu({ event, className }: { event: EventDetail; className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const row = 'press flex min-h-14 w-full items-center gap-3 rounded-control px-3 text-body font-bold hover:bg-sunken';
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpened(true);
          setOpen(true);
        }}
        className={cn('press inline-flex min-h-11 items-center gap-2 rounded-control text-meta font-extrabold underline decoration-line-strong underline-offset-4 hover:decoration-fg', className)}
      >
        <CalendarPlus size={16} aria-hidden="true" />
        {t('discovery.event.calendar')}
      </button>
      {opened ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={t('discovery.event.calendar')}>
          <ul className="flex flex-col gap-1 pb-2">
            <li>
              <a
                className={row}
                href={googleCalendarUrl(event, typeof window === 'undefined' ? event.shareUrl : window.location.href) ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
              >
                <CalendarClock size={20} aria-hidden="true" />
                {t('discovery.event.calendarGoogle')}
                <ExternalLink size={14} aria-hidden="true" className="ms-auto text-fg-3" />
                <span className="sr-only">{t('a11y.opensInNewTab')}</span>
              </a>
            </li>
            <li>
              <a className={row} href={`/calendar/events/${event.citySlug}/${event.slug}`} onClick={() => setOpen(false)}>
                <CalendarPlus size={20} aria-hidden="true" />
                {t('discovery.event.calendarFile')}
              </a>
            </li>
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}

export interface EventScreenProps {
  event: EventDetail;
  similar: EventCardData[];
  breadcrumbs: Crumb[];
  cityName: string;
  /** Server render time, so the countdown badge matches on both sides. */
  now: string;
}

export function EventScreen({ event, similar, breadcrumbs, cityName, now }: EventScreenProps) {
  const { t, tn, locale } = useI18n();
  const attendance = useAttendance(event);
  const friends = friendsLabel(event.friendsGoing, locale, t, tn);
  const timing = eventTiming(event.startsAt, event.endsAt, event.timezone, new Date(now));
  const cancelled = event.status === 'cancelled';
  const ended = timing.kind === 'ended' || event.status === 'completed';
  const joinable = !cancelled && !ended && COMMENTABLE.has(event.status);
  const booking = safeExternalUrl(event.bookingUrl);
  const sourceUrl = safeExternalUrl(event.source?.url);
  const when = event.startsAt ? formatEventWhen(event.startsAt, event.timezone, locale, event.endsAt) : null;
  const place = event.venueDetail?.name ?? event.venue?.name ?? event.locationName;
  const address = event.address ?? event.venueDetail?.address ?? null;
  const distance = formatDistance(event.distanceKm);
  const venueHref = event.venueDetail ? routes.venue(event.venueDetail.citySlug, event.venueDetail.slug) : null;
  const organizerHref = event.organizer ? routes.organizer(event.organizer.slug) : null;
  const sharePath = `/${event.citySlug}/events/${event.slug}`;
  const [shares, setShares] = useState(event.shareCount);
  const checked = event.lastVerifiedAt
    ? dayPhrase(todayKey(event.timezone, new Date(event.lastVerifiedAt)), event.timezone, locale, { today: t('time.today'), tomorrow: t('time.tomorrow') })
    : null;

  useEffect(() => {
    track('event_view', { entityType: 'event', entityId: event.id });
  }, [event.id]);

  const onShared = (channel: string) => {
    setShares((n) => n + 1);
    track('event_share', { entityType: 'event', entityId: event.id, props: { channel } });
    void browserApi().events.share(event.id, channel).catch(() => undefined);
  };

  const countdown =
    timing.kind === 'ended'
      ? t('discovery.event.ended')
      : timing.kind === 'live'
        ? t('discovery.event.live')
        : timing.kind === 'today'
          ? t('discovery.event.today')
          : timing.kind === 'tomorrow'
            ? t('discovery.event.tomorrow')
            : timing.kind === 'days'
              ? tn('discovery.event.inDays', timing.days)
              : null;

  const shareProps = {
    url: sharePath,
    title: event.title,
    text: t('discovery.event.shareText', { title: event.title }),
    label: t('discovery.event.share'),
    onShared,
  };

  const goingButtons = (compact: boolean) => (
    <>
      <BurstButton
        pressed={attendance.attendance === 'going'}
        onPressedChange={(next) => attendance.request('going', next)}
        label={attendance.attendance === 'going' ? t('cards.youAreGoing') : t('cards.imGoing')}
        icon={Check}
        idleIcon={Footprints}
        showLabel
        drawOnPress
        size="lg"
        className="flex-1 whitespace-nowrap"
        count={!compact && attendance.goingCount > 0 ? attendance.goingCount : undefined}
      />
      <BurstButton
        pressed={attendance.attendance === 'interested'}
        onPressedChange={(next) => attendance.request('interested', next)}
        label={attendance.attendance === 'interested' ? t('discovery.event.youAreInterested') : t('discovery.event.interested')}
        icon={Star}
        showLabel={!compact}
        size="lg"
        className={compact ? 'aspect-square' : 'flex-1 whitespace-nowrap'}
        count={!compact && attendance.interestedCount > 0 ? attendance.interestedCount : undefined}
      />
    </>
  );

  const facts = (
    <dl className="divide-y divide-line rounded-card bg-raised px-4 shadow-card">
      {when || event.confidence !== 'suggestion' ? (
        <Fact icon={<CalendarClock size={18} />} label={t('event.when')}>
          {when ?? t('time.dateTba')}
          {event.startsAt && !ended && !cancelled ? <CalendarMenu event={event} className="!flex text-caption" /> : null}
        </Fact>
      ) : null}
      {place || address ? (
        <Fact icon={<MapPin size={18} />} label={t('event.where')}>
          {venueHref ? (
            <Link href={venueHref} className="underline decoration-line-strong underline-offset-4 hover:decoration-fg">
              {place}
            </Link>
          ) : (
            place
          )}
          {address ? <span className="block text-secondary font-medium text-fg-2">{address}</span> : null}
          {distance ? <span className="block text-caption text-fg-2">{t('cards.away', { distance })}</span> : null}
        </Fact>
      ) : null}
      {priceText(event) ? (
        <Fact icon={<Ticket size={18} />} label={t('event.price')}>
          {event.price.label}
        </Fact>
      ) : null}
    </dl>
  );

  const bookButton = (className?: string) =>
    booking && !cancelled && !ended ? (
      <a href={booking} target="_blank" rel="noopener noreferrer nofollow" className={buttonClass({ variant: 'inverse', size: 'lg', className })}>
        {t('event.book')}
        <ExternalLink size={16} aria-hidden="true" />
        <span className="sr-only">{t('a11y.opensInNewTab')}</span>
      </a>
    ) : null;

  return (
    <article className="mx-auto max-w-5xl">
      <Breadcrumbs items={breadcrumbs} label={t('discovery.city.breadcrumbs')} />

      <div className="relative -mx-4 overflow-hidden bg-sunken md:mx-0 md:rounded-xl">
        <Gallery
          sharedId={event.id}
          title={event.title}
          images={galleryImages(event.cover, event.images)}
          art={<PlaceArt seed={event.id} icon={event.category.icon} color={event.category.color} className="absolute inset-0" />}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-scrim/60 to-transparent" aria-hidden="true" />
        <div className="absolute start-3 top-3">
          <BackButton fallback={`/${event.citySlug}`} />
        </div>
        <div className="absolute end-3 top-3 flex items-center gap-2">
          <SaveEventButton event={event} />
          <ShareButton {...shareProps} variant="glass" />
        </div>
        {countdown ? (
          <span className="absolute bottom-3 start-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-meta font-extrabold text-on-accent shadow-card">
            <Clock3 size={14} aria-hidden="true" />
            {countdown}
          </span>
        ) : null}
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
        <div className="reveal flex min-w-0 flex-col gap-8 pt-5">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Link href={`/${event.citySlug}/events/c/${event.category.id}`} className="press">
                <Badge icon={<ApiIcon name={event.category.icon} size={12} />}>{event.category.name}</Badge>
              </Link>
              {event.categories
                .filter((c) => c.id !== event.category.id)
                .map((c) => (
                  <Badge key={c.id}>{c.name}</Badge>
                ))}
              {event.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
              {event.confidence === 'suggestion' ? <StatusBadge kind="suggestion" /> : null}
              {cancelled ? <StatusBadge kind="cancelled" /> : null}
              {event.price.isFree ? <StatusBadge kind="free" /> : null}
            </div>
            <h1 className="break-words text-headline md:text-display">{event.title}</h1>
            {event.friendsGoing.count > 0 && friends ? (
              <p className="flex items-center gap-2 text-secondary font-bold">
                <AvatarStack users={event.friendsGoing.sample} total={event.friendsGoing.count} max={4} size={28} ring="friend" animate />
                {friends}
              </p>
            ) : null}
            {event.reasons.length > 0 ? (
              <p className="flex items-start gap-2 text-caption font-semibold text-fg-2">
                <Sparkles size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-violet" />
                <span>
                  <span className="sr-only">{t('discovery.event.reasons')}: </span>
                  {event.reasons.join(' · ')}
                </span>
              </p>
            ) : null}
            {cancelled ? (
              <div role="status" className="rounded-card bg-danger-soft p-4 text-danger">
                <p className="text-body font-extrabold">{t('event.cancelled')}</p>
                {event.cancelledReason ? <p className="text-secondary">{t('discovery.event.cancelledReason', { reason: event.cancelledReason })}</p> : null}
              </div>
            ) : null}
            {event.status === 'pending_review' ? <p className="rounded-card bg-violet-soft p-3 text-secondary font-bold">{t('discovery.event.pending')}</p> : null}
            {event.status === 'draft' ? <p className="rounded-card bg-violet-soft p-3 text-secondary font-bold">{t('discovery.event.draft')}</p> : null}
            {event.visibility === 'unlisted' ? <p className="text-caption font-bold text-fg-2">{t('discovery.event.unlisted')}</p> : null}
            {event.confidence === 'demo' ? <p className="text-secondary text-fg-2">{t('discovery.event.sampleNote')}</p> : null}
            {event.confidence === 'suggestion' ? <p className="text-secondary text-fg-2">{t('event.suggestionNote')}</p> : null}
          </header>

          <div className="lg:hidden">{facts}</div>

          {event.description ? (
            <section>
              <SectionHeader title={t('event.about')} />
              <ReadMore text={event.description} />
            </section>
          ) : null}

          {event.location ? (
            <section aria-labelledby="event-where">
              <h2 id="event-where" className="mb-3 text-section">
                {t('discovery.event.location')}
              </h2>
              <MiniMap location={event.location} title={place ?? event.title} color={event.category.color} icon={event.category.icon} href={mapHref(event.location)} />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 text-secondary">
                  <span className="block font-extrabold">{place}</span>
                  {address ? <span className="block text-fg-2">{address}</span> : null}
                </p>
                <div className="flex flex-wrap gap-2">
                  <a href={directionsHref(event.location)} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary' })}>
                    <Navigation size={18} aria-hidden="true" />
                    {t('discovery.event.directions')}
                    <span className="sr-only">{t('a11y.opensInNewTab')}</span>
                  </a>
                  {venueHref ? (
                    <Link href={venueHref} className={buttonClass({ variant: 'ghost' })}>
                      {t('discovery.event.seePlace')}
                    </Link>
                  ) : null}
                </div>
              </div>
              {event.venueDetail?.attribution ? <p className="mt-2 text-caption text-fg-3">{event.venueDetail.attribution}</p> : null}
            </section>
          ) : null}

          <Attendees eventId={event.id} goingCount={attendance.goingCount} interestedCount={attendance.interestedCount} friends={event.friendsGoing.sample} />

          {event.organizer ? (
            <section>
              <SectionHeader title={t('event.organizedBy')} />
              <div className="relative flex min-h-16 items-center gap-3 rounded-card bg-raised p-3 shadow-card">
                <Img
                  image={event.organizer.logo}
                  sizes="48px"
                  ratio={1}
                  credit="tooltip"
                  className="w-12 shrink-0 rounded-full"
                  fallback={<span className="absolute inset-0 flex items-center justify-center bg-violet-soft text-subsection font-extrabold">{event.organizer.name.slice(0, 1).toUpperCase()}</span>}
                />
                <p className="flex min-w-0 items-center gap-2 text-body font-extrabold">
                  {organizerHref ? (
                    <Link href={organizerHref} className="stretched truncate">
                      {event.organizer.name}
                    </Link>
                  ) : (
                    <span className="truncate">{event.organizer.name}</span>
                  )}
                  {event.organizer.verified ? <BadgeCheck size={18} role="img" aria-label={t('badge.verified')} className="shrink-0 text-success" /> : null}
                </p>
              </div>
            </section>
          ) : null}

          <Comments eventId={event.id} count={event.commentCount} timezone={event.timezone} open={COMMENTABLE.has(event.status)} />

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-caption text-fg-2">
              {event.source ? (
                <>
                  {t('event.source')}:{' '}
                  {sourceUrl ? (
                    <a href={sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                      {event.source.name}
                    </a>
                  ) : (
                    event.source.name
                  )}
                  {checked ? ' · ' : ''}
                </>
              ) : null}
              {checked ? t('event.lastChecked', { date: checked }) : null}
              {shares > 0 ? <span className="block">{tn('discovery.event.shared', shares)}</span> : null}
            </p>
            <ReportButton targetType="event" targetId={event.id} name={event.title} label={t('discovery.event.report')} />
          </footer>
        </div>

        <aside className="hidden pt-5 lg:sticky lg:top-20 lg:block" aria-label={t('discovery.event.actions')}>
          <div className="flex flex-col gap-3">
            {facts}
            {joinable ? <div className="flex flex-col gap-2">{goingButtons(false)}</div> : null}
            {bookButton('w-full')}
            {booking && joinable ? <p className="text-caption text-fg-2">{t('discovery.event.bookNote')}</p> : null}
            <ShareButton {...shareProps} className="w-full" />
          </div>
        </aside>
      </div>

      {similar.length > 0 ? (
        <section className="mt-12">
          <SectionHeader title={t('event.similar')} subtitle={cityName} seeAllHref={`/${event.citySlug}/events/c/${event.category.id}`} seeAllLabel={t('common.seeAll')} />
          <Rail label={t('event.similar')} itemClassName="w-[78%] max-w-[320px] sm:w-[280px]">
            {similar.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </Rail>
        </section>
      ) : null}

      {joinable || (booking && !ended && !cancelled) ? (
        <div className="sticky bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom)+0.5rem)] z-20 -mx-1 mt-6 sm:bottom-3 lg:hidden">
          <div className="glass flex items-center gap-2 rounded-full border border-line/60 p-2 shadow-raised">
            {joinable ? goingButtons(true) : null}
            {bookButton(joinable ? '!rounded-full !px-5' : 'w-full !rounded-full')}
          </div>
        </div>
      ) : null}
    </article>
  );
}
