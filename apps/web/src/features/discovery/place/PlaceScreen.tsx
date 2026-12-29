'use client';

import { formatDistance, type HangoutCard as HangoutData, type VenueDetail, type VenueGoing } from '@irl/shared';
import { AtSign, BadgeCheck, CalendarDays, Clock, ExternalLink, Globe, Navigation, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { GoingPanel } from '@/components/cards/GoingPanel';
import { HangoutCard, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';
import { safeExternalUrl } from '@/lib/seo';
import { typePlural } from '../content/names';
import { directionsHref, mapHref, MiniMap } from '../map/MiniMap';
import { BackButton } from '../shared/BackButton';
import { Breadcrumbs, type Crumb } from '../shared/Breadcrumbs';
import { Gallery, galleryImages } from '../shared/Gallery';
import { ReadMore } from '../shared/ReadMore';
import { ReportButton } from '../shared/ReportButton';
import { ShareButton } from '../shared/ShareButton';
import { AddPhoto } from './AddPhoto';
import { formatOpeningHours } from './hours';

const INSTAGRAM = /^[A-Za-z0-9_.]{1,30}$/;

export interface PlaceScreenProps {
  venue: VenueDetail;
  timezone: string;
  cityName: string;
  going?: VenueGoing;
  nearby: HangoutData[];
  breadcrumbs: Crumb[];
}

export function PlaceScreen({ venue: initial, timezone, cityName, going, nearby, breadcrumbs }: PlaceScreenProps) {
  const { t, tn, locale } = useI18n();
  const [venue, setVenue] = useState(initial);
  const info = useVenueTypeInfo(venue.venueType);
  const website = safeExternalUrl(venue.website);
  const instagram = venue.instagramHandle && INSTAGRAM.test(venue.instagramHandle.replace(/^@/, '')) ? venue.instagramHandle.replace(/^@/, '') : null;
  const distance = formatDistance(venue.distanceKm);
  const hours = formatOpeningHours(venue.openingHours, locale, {
    open247: t('discovery.place.open247'),
    closed: t('discovery.place.closed'),
    holidays: t('discovery.place.holidays'),
  });
  const path = `/${venue.citySlug}/venues/${venue.slug}`;
  const plural = typePlural(venue.venueType, locale, info.name);
  const typeHref = `/${venue.citySlug}/places?type=${encodeURIComponent(venue.venueType)}`;
  const art = <PlaceArt seed={venue.id} icon={info.icon} color={info.color} venueType={venue.venueType} className="absolute inset-0" />;

  useEffect(() => {
    track('venue_view', { entityType: 'venue', entityId: venue.id });
  }, [venue.id]);

  return (
    <article className="mx-auto max-w-5xl">
      <Breadcrumbs items={breadcrumbs} label={t('discovery.city.breadcrumbs')} />
      <div className="relative -mx-4 overflow-hidden bg-sunken md:mx-0 md:rounded-xl">
        <Gallery
          sharedId={venue.id}
          title={venue.name}
          images={galleryImages(venue.cover, venue.images)}
          art={art}
          ratio="aspect-[4/3] md:aspect-[21/9]"
          action={(image) =>
            venue.visitorPhotoIds.includes(image.id) ? (
              <ReportButton compact key={image.id} targetType="venue_photo" targetId={image.id} name={t('discovery.place.thisPhoto')} label={t('discovery.place.reportPhoto')} className="bg-scrim text-on-dark hover:bg-scrim hover:text-on-dark" />
            ) : null
          }
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-scrim/60 to-transparent" aria-hidden="true" />
        <div className="absolute start-3 top-3">
          <BackButton fallback={`/${venue.citySlug}/places`} />
        </div>
        <div className="absolute end-3 top-3">
          <ShareButton variant="glass" url={path} title={venue.name} text={t('discovery.place.shareText', { name: venue.name })} label={t('discovery.place.share')} />
        </div>
      </div>

      <div className="reveal pt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-8">
          <header className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Link href={typeHref} className="press">
                <Badge icon={<ApiIcon name={info.icon} size={12} />}>{info.name}</Badge>
              </Link>
              {venue.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
            </div>
            <h1 className="break-words text-headline md:text-display">{venue.name}</h1>
            <p className="text-body text-fg-2">{[venue.address ?? venue.locality, distance ? t('cards.away', { distance }) : null].filter(Boolean).join(' · ')}</p>
            {venue.goingThisWeek > 0 || venue.upcomingCount > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {venue.goingThisWeek > 0 ? (
                  <li className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1.5 text-meta font-extrabold">
                    <Users size={15} aria-hidden="true" />
                    {tn('discovery.place.goingWeek', venue.goingThisWeek)}
                  </li>
                ) : null}
                {venue.upcomingCount > 0 ? (
                  <li className="inline-flex items-center gap-1.5 rounded-full bg-violet-soft px-3 py-1.5 text-meta font-extrabold">
                    <CalendarDays size={15} aria-hidden="true" />
                    {tn('cards.upcoming', venue.upcomingCount)}
                  </li>
                ) : null}
              </ul>
            ) : null}
            {venue.confidence === 'demo' ? <p className="text-secondary text-fg-2">{t('place.sampleNote')}</p> : null}
            {venue.attribution ? <p className="text-caption text-fg-3">{venue.attribution}</p> : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <a href={directionsHref(venue.location)} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary' })}>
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
              {instagram ? (
                <a href={`https://www.instagram.com/${instagram}/`} target="_blank" rel="noopener noreferrer nofollow" className={buttonClass({ variant: 'ghost' })}>
                  <AtSign size={18} aria-hidden="true" />
                  {t('discovery.place.instagram')}
                  <span className="sr-only">{t('a11y.opensInNewTab')}</span>
                </a>
              ) : null}
            </div>
          </header>

          <AddPhoto venueId={venue.id} onAdded={setVenue} />

          <GoingPanel venueId={venue.id} timezone={timezone} initial={going} />

          <section>
            <SectionHeader title={t('place.upcoming')} />
            {venue.upcoming.length > 0 ? (
              <ul className="stagger grid grid-cols-1 gap-3">
                {venue.upcoming.map((e) => (
                  <li key={e.id}>
                    <EventCard event={e} variant="compact" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-card bg-sunken p-4 text-secondary text-fg-2">{t('place.noUpcoming')}</p>
            )}
          </section>

          {venue.description ? (
            <section>
              <SectionHeader title={t('place.about')} />
              <ReadMore text={venue.description} />
            </section>
          ) : null}
        </div>

        <aside className="mt-8 flex flex-col gap-6 lg:sticky lg:top-20 lg:mt-0" aria-label={t('discovery.place.location')}>
          <section aria-labelledby="place-where">
            <h2 id="place-where" className="mb-3 text-subsection">
              {t('discovery.place.location')}
            </h2>
            <MiniMap location={venue.location} title={venue.name} color={info.color} icon={info.icon} href={mapHref(venue.location, 16)} className="lg:aspect-square" />
            {venue.address ? <p className="mt-2 text-secondary text-fg-2">{venue.address}</p> : null}
            <p className="mt-1 text-caption text-fg-3">{venue.attribution}</p>
          </section>

          {hours ? (
            <section aria-labelledby="place-hours">
              <h2 id="place-hours" className="mb-3 text-subsection">
                {t('place.hours')}
              </h2>
              <dl className="rounded-card bg-raised px-4 py-2 shadow-card">
                {hours.rows.map((row, i) => (
                  <div key={i} className="flex min-h-10 items-start justify-between gap-4 py-2">
                    <dt className={cn('flex items-center gap-2 text-secondary font-bold', !row.days && 'sr-only')}>
                      <Clock size={14} aria-hidden="true" />
                      {row.days ?? t('discovery.place.hours')}
                    </dt>
                    <dd className={cn('text-secondary text-fg-2 tabular', row.days ? 'text-end' : 'flex items-center gap-2')}>
                      {!row.days ? <Clock size={14} aria-hidden="true" /> : null}
                      {row.time}
                    </dd>
                  </div>
                ))}
              </dl>
              {hours.fromOsm ? <p className="mt-2 text-caption text-fg-2">{t('discovery.place.hoursOsm')}</p> : null}
            </section>
          ) : null}

          {venue.organizers.length > 0 ? (
            <section aria-labelledby="place-organisers">
              <h2 id="place-organisers" className="mb-3 text-subsection">
                {t('discovery.place.organisers')}
              </h2>
              <ul className="flex flex-col gap-2">
                {venue.organizers.map((o) => {
                  const href = routes.organizer(o.slug);
                  return (
                    <li key={o.id} className="relative flex min-h-12 items-center gap-2 rounded-card bg-raised px-4 shadow-card">
                      {href ? (
                        <Link href={href} className="stretched truncate text-body font-bold">
                          {o.name}
                        </Link>
                      ) : (
                        <span className="truncate text-body font-bold">{o.name}</span>
                      )}
                      {o.verified ? <BadgeCheck size={18} role="img" aria-label={t('badge.verified')} className="shrink-0 text-success" /> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <ReportButton targetType="venue" targetId={venue.id} name={venue.name} label={t('discovery.place.report')} className="self-start" />
        </aside>
      </div>

      {nearby.length > 0 ? (
        <section className="mt-12">
          <SectionHeader title={t('discovery.place.nearby')} subtitle={cityName} seeAllHref={typeHref} seeAllLabel={t('common.seeAll')} />
          <Rail label={t('discovery.place.nearby')} itemClassName="w-[72%] max-w-[300px] sm:w-[280px]">
            {nearby.map((h) => (
              <HangoutCard key={h.id} hangout={h} />
            ))}
          </Rail>
          <p className="mt-2">
            <Link href={typeHref} className="inline-flex min-h-11 items-center text-meta font-extrabold underline decoration-line-strong underline-offset-4 hover:decoration-fg">
              {t('discovery.place.morePlaces', { type: plural.toLocaleLowerCase(locale === 'hi' ? 'hi-IN' : 'en-IN'), city: cityName })}
            </Link>
          </p>
        </section>
      ) : null}
    </article>
  );
}
