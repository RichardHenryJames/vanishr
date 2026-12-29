'use client';

import { formatDistance, type VenueDetail, type VenueGoing } from '@irl/shared';
import { Clock, ExternalLink, Globe, Navigation } from 'lucide-react';
import { useEffect } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { GoingPanel } from '@/components/cards/GoingPanel';
import { useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { sharedElementName } from '@/components/motion/ViewTransition';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { safeExternalUrl } from '@/lib/seo';
import { BackButton } from './EventDetailView';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** Opening hours keys are free text from the data source; known weekday names are localised. */
function dayName(key: string, locale: 'en' | 'hi'): string {
  const index = DAYS.indexOf(key.toLowerCase().trim());
  if (index < 0) return key;
  // 2024-01-01 was a Monday.
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + index, 12)));
}

/** Foundation place page: the place, then "who's going" right away, then what is on there. */
export function VenueDetailView({ venue, timezone, going }: { venue: VenueDetail; timezone: string; going?: VenueGoing }) {
  const { t, locale } = useI18n();
  const info = useVenueTypeInfo(venue.venueType);
  const website = safeExternalUrl(venue.website);
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${venue.location.lat},${venue.location.lng}`)}`;
  const hours = venue.openingHours ? Object.entries(venue.openingHours) : [];
  const distance = formatDistance(venue.distanceKm);

  useEffect(() => {
    track('venue_view', { entityType: 'venue', entityId: venue.id });
  }, [venue.id]);

  return (
    <article className="mx-auto max-w-3xl">
      <div className="relative -mx-4 overflow-hidden md:mx-0 md:rounded-xl">
        <Img
          image={venue.cover}
          sizes="(min-width: 768px) 768px, 100vw"
          ratio={4 / 3}
          priority
          viewTransitionName={sharedElementName(venue.id)}
          fallback={<PlaceArt seed={venue.id} icon={info.icon} color={info.color} venueType={venue.venueType} className="absolute inset-0" />}
          className="md:!aspect-[21/9]"
        />
        <div className="absolute start-3 top-3">
          <BackButton />
        </div>
      </div>

      <div className="reveal flex flex-col gap-6 pt-4">
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge icon={<ApiIcon name={info.icon} size={12} />}>{info.name}</Badge>
            {venue.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
          </div>
          <h1 className="text-headline md:text-display">{venue.name}</h1>
          <p className="text-body text-fg-2">
            {[venue.address ?? venue.locality, distance ? t('cards.away', { distance }) : null].filter(Boolean).join(' · ')}
          </p>
          {venue.confidence === 'demo' ? <p className="text-secondary text-fg-2">{t('place.sampleNote')}</p> : null}
          <div className="flex flex-wrap gap-2 pt-1">
            <a href={directions} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary' })}>
              <Navigation size={18} aria-hidden="true" />
              {t('place.directions')}
              <span className="sr-only">{t('a11y.opensInNewTab')}</span>
            </a>
            {website ? (
              <a href={website} target="_blank" rel="noopener noreferrer nofollow" className={buttonClass({ variant: 'ghost' })}>
                <Globe size={18} aria-hidden="true" />
                {t('place.website')}
                <ExternalLink size={14} aria-hidden="true" />
                <span className="sr-only">{t('a11y.opensInNewTab')}</span>
              </a>
            ) : null}
          </div>
        </header>

        <GoingPanel venueId={venue.id} timezone={timezone} initial={going} />

        <section>
          <SectionHeader title={t('place.upcoming')} />
          {venue.upcoming.length > 0 ? (
            <ul className="stagger grid gap-3">
              {venue.upcoming.map((e) => (
                <li key={e.id}>
                  <EventCard event={e} variant="compact" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-secondary text-fg-2">{t('place.noUpcoming')}</p>
          )}
        </section>

        {venue.description ? (
          <section>
            <SectionHeader title={t('place.about')} />
            <p className="whitespace-pre-line text-body">{venue.description}</p>
          </section>
        ) : null}

        {hours.length > 0 ? (
          <section>
            <SectionHeader title={t('place.hours')} />
            <dl className="rounded-card bg-raised px-4 py-2 shadow-card">
              {hours.map(([key, value]) => (
                <div key={key} className="flex min-h-9 items-center justify-between gap-4">
                  <dt className="flex items-center gap-2 text-secondary font-bold">
                    <Clock size={14} aria-hidden="true" />
                    {dayName(key, locale)}
                  </dt>
                  <dd className="text-secondary text-fg-2 tabular">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {venue.attribution ? <p className="text-caption text-fg-3">{venue.attribution}</p> : null}
      </div>
    </article>
  );
}
