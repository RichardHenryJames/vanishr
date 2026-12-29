'use client';

import type { VenueDetail, VenueGoing } from '@irl/shared';
import { ArrowLeft, ChevronRight, MapPin } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { GoingPanel } from '@/components/cards/GoingPanel';
import { PlaceCover, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { useMeta } from '@/components/providers/MetaProvider';
import { CREATE_ACTIONS, createHref, type CreateAction } from '@/components/shell/create-actions';
import { StatusBadge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { dayPhrase } from '@/lib/dates';
import { NAV, routes } from '@/lib/routes';

function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="press -ms-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-meta font-extrabold text-fg-2 hover:bg-sunken hover:text-fg">
      <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
      {children}
    </Link>
  );
}

/** The four things you can start. "I'm going" works today; the rest say they are coming. */
export function CreateHome() {
  const { t } = useI18n();
  const ordered = [...CREATE_ACTIONS].sort((a, b) => Number(b.built) - Number(a.built));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('create.title')} subtitle={t('create.subtitle')} />
      <ul className="stagger grid gap-3 sm:grid-cols-2">
        {ordered.map((action) => (
          <li key={action.id} className={cn(action.id === 'going' && 'sm:col-span-2')}>
            <ActionCard action={action} hero={action.id === 'going'} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActionCard({ action, hero }: { action: CreateAction; hero: boolean }) {
  const { t } = useI18n();
  const Icon = action.icon;
  return (
    <Link
      href={createHref(action.id)}
      className={cn('press flex h-full min-h-24 items-center gap-4 rounded-card p-4 shadow-card transition-colors', hero ? 'bg-accent text-on-accent hover:bg-accent-press sm:p-6' : 'bg-raised hover:bg-sunken')}
    >
      <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl', hero ? 'bg-on-accent text-accent' : 'bg-sunken text-fg')}>
        <Icon size={24} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-subsection">
          {t(action.title)}
          {action.built ? null : <StatusBadge kind="soon" />}
        </span>
        <span className={cn('mt-0.5 block text-secondary', hero ? 'opacity-80' : 'text-fg-2')}>{t(action.hint)}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 rtl:rotate-180" />
    </Link>
  );
}

/** Event and community composers arrive in the next wave; say so and offer what works. */
export function CreateSoon({ type }: { type: 'event' | 'community' }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href={NAV.create}>{t('create.backToCreate')}</BackLink>
      <PageHeader title={t(type === 'event' ? 'create.event' : 'create.community')} subtitle={t(type === 'event' ? 'create.eventHint' : 'create.communityHint')} />
      <EmptyState
        art={type === 'event' ? 'no-events' : 'no-communities'}
        title={t('states.comingTitle')}
        body={t('create.soonBody')}
        action={<LinkButton href={createHref('going')}>{t('create.going')}</LinkButton>}
      />
    </div>
  );
}

/** Where "Make it a plan" lands until squad plans are built: the place and day are kept in the address. */
export function PlanSoon({ venue, date }: { venue: VenueDetail | null; date: string | null }) {
  const { t, locale } = useI18n();
  const { meta, city } = useMeta();
  const timezone = (venue && meta.cities.find((c) => c.slug === venue.citySlug)?.timezone) || city.timezone;
  const href = venue ? routes.venue(venue.citySlug, venue.slug) : null;
  const when = date ? dayPhrase(date, timezone, locale, { today: t('time.today'), tomorrow: t('time.tomorrow') }) : null;
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href={href ?? NAV.create}>{href ? t('create.backToPlace') : t('create.backToCreate')}</BackLink>
      <PageHeader title={t('create.plan')} subtitle={t('create.planHint')} />
      {venue && when ? <p className="mb-4 rounded-card bg-accent-soft p-4 text-body font-extrabold">{t('create.planFor', { place: venue.name, date: when })}</p> : null}
      <EmptyState art="no-plans" title={t('states.comingTitle')} body={t('create.planSoonBody')} action={<LinkButton href={href ?? createHref('going')}>{href ? t('create.backToPlace') : t('create.going')}</LinkButton>} />
    </div>
  );
}

/** "I'm going" for the chosen place: who else is going, per day. */
export function GoingComposer({ venue, timezone, going }: { venue: VenueDetail; timezone: string; going?: VenueGoing }) {
  const { t } = useI18n();
  const info = useVenueTypeInfo(venue.venueType);
  const href = routes.venue(venue.citySlug, venue.slug);
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href={createHref('going')}>{t('create.pickAnother')}</BackLink>
      <div className="mb-4 flex items-center gap-3">
        <PlaceCover venue={venue} sizes="80px" ratio={1} className="w-20 shrink-0 rounded-card" />
        <div className="min-w-0">
          <h1 className="text-headline">
            {href ? (
              <Link href={href} className="hover:underline">
                {venue.name}
              </Link>
            ) : (
              venue.name
            )}
          </h1>
          <p className="flex items-center gap-1 text-secondary text-fg-2">
            <MapPin size={14} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{[info.name, venue.locality].filter(Boolean).join(' · ')}</span>
          </p>
          {venue.attribution ? <p className="truncate text-[11px] text-fg-3">{venue.attribution}</p> : null}
        </div>
      </div>
      <GoingPanel venueId={venue.id} timezone={timezone} initial={going} />
    </div>
  );
}
