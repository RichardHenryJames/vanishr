'use client';

import type { AdminOverview } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, CheckCircle2, ChevronRight, Flag, MapPin, Store, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { ErrorState } from '@/components/ui/EmptyState';
import { StatTile, useNumber } from '@/features/social/ui/Charts';
import { RowsSkeleton } from '@/features/social/ui/Layout';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { AdminHeader, useDateText } from './ui';

const QUEUES: { key: keyof AdminOverview['queues']; href: string; icon: LucideIcon }[] = [
  { key: 'reportsOpen', href: '/admin/reports', icon: Flag },
  { key: 'eventsPending', href: '/admin/events?status=pending_review', icon: CalendarCheck },
  { key: 'organizerRequests', href: '/admin/organizers', icon: Store },
  { key: 'venuesPending', href: '/admin/venues?status=pending_review', icon: MapPin },
  { key: 'communitiesPending', href: '/admin/communities?status=pending_review', icon: Users },
];

const COUNTS: (keyof AdminOverview['counts'])[] = ['users', 'activeUsers', 'suspendedUsers', 'upcomingEvents', 'eventsPublished', 'venues', 'communities', 'organizers', 'verifiedOrganizers', 'citiesLive', 'sourcesEnabled'];

export function Overview() {
  const { t } = useI18n();
  const number = useNumber();
  const { dateTime } = useDateText();
  const overview = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => browserApi().admin.overview(), refetchInterval: 60_000 });
  const data = overview.data;
  const clear = data && QUEUES.every((q) => data.queues[q.key] === 0);

  return (
    <>
      <AdminHeader title={t('admin.overview.title')} subtitle={t('admin.overview.subtitle')} actions={data ? <span className="text-caption text-fg-3">{t('admin.overview.asOf', { time: dateTime(data.generatedAt) })}</span> : null} />
      {overview.isPending ? (
        <RowsSkeleton rows={4} height="h-24" />
      ) : overview.isError || !data ? (
        <ErrorState onRetry={() => void overview.refetch()} />
      ) : (
        <>
          <section aria-labelledby="queues" className="mb-8">
            <h2 id="queues" className="mb-3 text-subsection">
              {t('admin.overview.queues')}
            </h2>
            {clear ? (
              <p className="pop mb-3 flex items-center gap-2 rounded-card bg-accent-soft p-4 text-body font-extrabold">
                <CheckCircle2 size={20} aria-hidden="true" className="text-success" />
                {t('admin.overview.allClear')}
              </p>
            ) : null}
            <ul className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {QUEUES.map(({ key, href, icon: Icon }) => (
                <li key={key}>
                  <Link href={href} className="press flex min-h-20 items-center gap-3 rounded-card bg-raised p-4 shadow-card hover:bg-sunken">
                    <span className={data.queues[key] > 0 ? 'flex h-11 w-11 items-center justify-center rounded-full bg-accent text-on-accent' : 'flex h-11 w-11 items-center justify-center rounded-full bg-sunken text-fg-3'}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="tabular block text-subsection">{number(data.queues[key])}</span>
                      <span className="block text-secondary text-fg-2">{t(`admin.overview.${key}`)}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" className="text-fg-3 rtl:rotate-180" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="counts">
            <h2 id="counts" className="mb-3 text-subsection">
              {t('admin.overview.counts')}
            </h2>
            <ul className="stagger grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {COUNTS.map((key) => (
                <li key={key}>
                  <StatTile label={t(`admin.overview.${key}`)} value={data.counts[key]} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
