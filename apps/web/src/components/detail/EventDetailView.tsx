'use client';

import { formatDistance, formatEventWhen, type EventCard as EventCardData, type EventDetail } from '@irl/shared';
import { ArrowLeft, BadgeCheck, CalendarClock, Check, ExternalLink, MapPin, Share2, Ticket } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { SaveEventButton, useEventGoing } from '@/components/cards/hooks';
import { friendsLabel } from '@/components/cards/labels';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { BurstButton } from '@/components/motion/BurstButton';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { sharedElementName, useTransitionBack } from '@/components/motion/ViewTransition';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { buttonClass, IconButton } from '@/components/ui/Button';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { dayPhrase, todayKey } from '@/lib/dates';
import { safeExternalUrl } from '@/lib/seo';

export function BackButton({ fallback = '/explore' }: { fallback?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const back = useTransitionBack();
  return (
    <IconButton variant="glass" label={t('common.back')} onClick={() => (window.history.length > 1 ? back() : router.push(fallback))}>
      <ArrowLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
    </IconButton>
  );
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-sunken">
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-label text-fg-3">{label}</dt>
        <dd className="text-body font-bold">{children}</dd>
      </div>
    </div>
  );
}

/** Foundation event page: the cover morphs in from the card, the key facts come first, Save and Going are one tap. */
export function EventDetailView({ event, similar, venueHref }: { event: EventDetail; similar: EventCardData[]; venueHref: string | null }) {
  const { t, tn, locale } = useI18n();
  const toast = useToast();
  const going = useEventGoing(event);
  const friends = friendsLabel(event.friendsGoing, locale, t, tn);
  const cancelled = event.status === 'cancelled';
  const booking = safeExternalUrl(event.bookingUrl);
  const sourceUrl = safeExternalUrl(event.source?.url);
  const when = event.startsAt ? formatEventWhen(event.startsAt, event.timezone, locale, event.endsAt) : null;
  const place = event.venueDetail?.name ?? event.venue?.name ?? event.locationName;
  const address = event.address ?? event.venueDetail?.address ?? null;
  const distance = formatDistance(event.distanceKm);
  const checked = event.lastVerifiedAt
    ? dayPhrase(todayKey(event.timezone, new Date(event.lastVerifiedAt)), event.timezone, locale, { today: t('time.today'), tomorrow: t('time.tomorrow') })
    : null;

  useEffect(() => {
    track('event_view', { entityType: 'event', entityId: event.id });
  }, [event.id]);

  const share = async () => {
    const url = event.shareUrl || window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: event.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast({ tone: 'success', title: t('event.linkCopied') });
      }
      track('event_share', { entityType: 'event', entityId: event.id });
      void browserApi().events.share(event.id, 'web').catch(() => undefined);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast({ tone: 'error', title: t('event.shareFailed') });
    }
  };

  return (
    <article className="mx-auto max-w-3xl">
      <div className="relative -mx-4 overflow-hidden md:mx-0 md:rounded-xl">
        <Img
          image={event.cover}
          sizes="(min-width: 768px) 768px, 100vw"
          ratio={4 / 3}
          priority
          viewTransitionName={sharedElementName(event.id)}
          fallback={<PlaceArt seed={event.id} icon={event.category.icon} color={event.category.color} className="absolute inset-0" />}
          className="md:!aspect-[16/9]"
        />
        <div className="absolute start-3 top-3">
          <BackButton />
        </div>
        <div className="absolute end-3 top-3 flex items-center gap-2">
          <SaveEventButton event={event} />
          <IconButton variant="glass" label={t('event.share')} onClick={() => void share()}>
            <Share2 size={20} aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      <div className="reveal flex flex-col gap-6 pt-4">
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge icon={<ApiIcon name={event.category.icon} size={12} />}>{event.category.name}</Badge>
            {event.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
            {event.confidence === 'suggestion' ? <StatusBadge kind="suggestion" /> : null}
            {cancelled ? <StatusBadge kind="cancelled" /> : null}
          </div>
          <h1 className="text-headline md:text-display">{event.title}</h1>
          {cancelled ? (
            <p role="status" className="rounded-card bg-danger-soft p-3 text-body font-bold text-danger">
              {t('event.cancelled')}
              {event.cancelledReason ? `: ${event.cancelledReason}` : ''}
            </p>
          ) : null}
          {event.confidence === 'demo' ? <p className="text-secondary text-fg-2">{t('event.sampleNote')}</p> : null}
          {event.confidence === 'suggestion' ? <p className="text-secondary text-fg-2">{t('event.suggestionNote')}</p> : null}
        </header>

        <dl className="divide-y divide-line rounded-card bg-raised px-4 shadow-card">
          <Fact icon={<CalendarClock size={18} />} label={t('event.when')}>
            {when ?? t('time.dateTba')}
          </Fact>
          {place ? (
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
          <Fact icon={<Ticket size={18} />} label={t('event.price')}>
            {event.price.label}
          </Fact>
        </dl>

        {!cancelled ? (
          <div className="flex flex-wrap items-center gap-3">
            <BurstButton
              pressed={going.going}
              onPressedChange={going.request}
              label={going.going ? t('cards.youAreGoing') : t('cards.imGoing')}
              icon={Check}
              showLabel
              drawOnPress
              size="lg"
              count={going.count > 0 ? going.count : undefined}
            />
            {booking ? (
              <a href={booking} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
                {t('event.book')}
                <ExternalLink size={16} aria-hidden="true" />
                <span className="sr-only">{t('a11y.opensInNewTab')}</span>
              </a>
            ) : null}
            {event.friendsGoing.count > 0 && friends ? (
              <span className="flex items-center gap-2 text-secondary font-bold">
                <AvatarStack users={event.friendsGoing.sample} total={event.friendsGoing.count} max={3} size={28} ring="friend" />
                {friends}
              </span>
            ) : null}
          </div>
        ) : null}

        {event.description ? (
          <section>
            <SectionHeader title={t('event.about')} />
            <p className="whitespace-pre-line text-body text-fg">{event.description}</p>
          </section>
        ) : null}

        {event.organizer ? (
          <section>
            <SectionHeader title={t('event.organizedBy')} />
            <p className="flex items-center gap-2 text-body font-bold">
              {event.organizer.name}
              {event.organizer.verified ? <BadgeCheck size={18} aria-label={t('badge.verified')} className="text-success" /> : null}
            </p>
          </section>
        ) : null}

        {event.source || checked ? (
          <p className="text-caption text-fg-2">
            {event.source ? (
              <>
                {t('event.source')}:{' '}
                {sourceUrl ? (
                  <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                    {event.source.name}
                  </a>
                ) : (
                  event.source.name
                )}
                {checked ? ' · ' : ''}
              </>
            ) : null}
            {checked ? t('event.lastChecked', { date: checked }) : null}
          </p>
        ) : null}
      </div>

      {similar.length > 0 ? (
        <section className="mt-10">
          <SectionHeader title={t('event.similar')} />
          <Rail label={t('event.similar')} itemClassName="w-[78%] max-w-[320px] sm:w-[280px]">
            {similar.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </Rail>
        </section>
      ) : null}
    </article>
  );
}
