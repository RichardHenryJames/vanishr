'use client';

import { organizerPath, type OrganizerDetail } from '@irl/shared';
import { BadgeCheck, Flag, MapPin, Settings2, Share2 } from 'lucide-react';
import { EventCard } from '@/components/cards/EventCard';
import { VenueCard } from '@/components/cards/PlaceCards';
import { Img } from '@/components/motion/Img';
import { StatusBadge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { ProfileLinks } from '../profile/PublicProfileView';
import { useReport } from '../ui/ReportDialog';
import { useShare } from '../ui/share';

export function OrganizerLogo({ organizer, size = 96 }: { organizer: Pick<OrganizerDetail, 'logo' | 'name'>; size?: number }) {
  return (
    <span className="relative block shrink-0 overflow-hidden rounded-3xl bg-violet-soft" style={{ width: size, height: size }}>
      {organizer.logo ? (
        <Img image={organizer.logo} sizes={`${size}px`} ratio={1} credit="none" alt={organizer.name} />
      ) : (
        <span aria-hidden="true" className="flex h-full w-full items-center justify-center font-extrabold" style={{ fontSize: size * 0.4 }}>
          {organizer.name.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  );
}

export function OrganizerPublic({ organizer }: { organizer: OrganizerDetail }) {
  const { t, locale } = useI18n();
  const { share } = useShare();
  const { report, dialog } = useReport();
  const since = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' }).format(new Date(organizer.createdAt));
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <header className="flex flex-col items-center gap-4 rounded-xl bg-raised p-6 text-center shadow-card sm:flex-row sm:items-start sm:text-start">
        <OrganizerLogo organizer={organizer} />
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center justify-center gap-2 text-headline sm:justify-start">
            {organizer.name}
            {organizer.verified ? (
              <span title={t('badge.verified')} className="inline-flex text-success">
                <BadgeCheck size={26} aria-hidden="true" />
              </span>
            ) : null}
          </h1>
          {organizer.verified ? <StatusBadge kind="verified" className="mt-1" /> : null}
          {organizer.city ? (
            <p className="mt-1 flex items-center justify-center gap-1 text-secondary font-bold text-fg-2 sm:justify-start">
              <MapPin size={14} aria-hidden="true" />
              {organizer.city.name}
            </p>
          ) : null}
          {organizer.description ? <p className="mt-2 whitespace-pre-wrap break-words text-body">{organizer.description}</p> : null}
          <div className="mt-3">
            <ProfileLinks website={organizer.website} instagram={organizer.instagramHandle} />
          </div>
          <p className="mt-2 text-caption text-fg-3">{t('social.organizer.since', { date: since })}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            {organizer.canEdit ? (
              <LinkButton href={`/organizer/${organizer.id}`} leading={<Settings2 size={18} aria-hidden="true" />}>
                {t('social.organizer.manage')}
              </LinkButton>
            ) : null}
            <Button variant="secondary" onClick={() => void share({ title: organizer.name, url: organizerPath(organizer.slug) })} leading={<Share2 size={18} aria-hidden="true" />}>
              {t('common.share')}
            </Button>
            {!organizer.canEdit ? (
              <Button variant="ghost" onClick={() => report({ type: 'organizer', id: organizer.id })} leading={<Flag size={16} aria-hidden="true" />}>
                {t('social.report.action')}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <section>
        <SectionHeader title={t('social.organizer.upcoming')} />
        {organizer.upcoming.length === 0 ? (
          <EmptyState compact art="no-events" title={t('social.organizer.noUpcoming')} />
        ) : (
          <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {organizer.upcoming.map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {organizer.venues.length > 0 ? (
        <section>
          <SectionHeader title={t('social.organizer.venues')} />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {organizer.venues.map((venue) => (
              <li key={venue.id}>
                <VenueCard venue={venue} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {dialog}
    </div>
  );
}
