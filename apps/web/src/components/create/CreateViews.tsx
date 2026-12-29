'use client';

import type { VenueDetail, VenueGoing } from '@irl/shared';
import { ArrowLeft, ChevronRight, MapPin } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { GoingPanel } from '@/components/cards/GoingPanel';
import { PlaceCover, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { CREATE_ACTIONS, createHref, type CreateAction } from '@/components/shell/create-actions';
import { PageHeader } from '@/components/ui/PageHeader';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { routes } from '@/lib/routes';

function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="press -ms-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-meta font-extrabold text-fg-2 hover:bg-sunken hover:text-fg">
      <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
      {children}
    </Link>
  );
}

/** The four things you can start. "I'm going" leads because it takes one tap. */
export function CreateHome() {
  const { t } = useI18n();
  const ordered = [...CREATE_ACTIONS].sort((a, b) => Number(b.id === 'going') - Number(a.id === 'going'));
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
        <span className="block text-subsection">{t(action.title)}</span>
        <span className={cn('mt-0.5 block text-secondary', hero ? 'opacity-80' : 'text-fg-2')}>{t(action.hint)}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 rtl:rotate-180" />
    </Link>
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
