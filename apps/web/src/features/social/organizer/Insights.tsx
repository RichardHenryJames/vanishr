'use client';

import type { OrganizerDetail, OrganizerEventStats } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Eye, Heart, MousePointerClick, Share2, Users } from 'lucide-react';
import { useState } from 'react';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Form';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { BarList, StatTile } from '../ui/Charts';
import { RowsSkeleton } from '../ui/Layout';

const METRICS = ['impressions', 'views', 'saves', 'interested', 'going', 'shares'] as const;
type Metric = (typeof METRICS)[number];

const LABEL: Record<Metric, `social.organizer.${Metric}`> = {
  impressions: 'social.organizer.impressions',
  views: 'social.organizer.views',
  saves: 'social.organizer.saves',
  interested: 'social.organizer.interested',
  going: 'social.organizer.going',
  shares: 'social.organizer.shares',
};

const ICONS = { impressions: Eye, views: MousePointerClick, saves: Bookmark, interested: Heart, going: Users, shares: Share2 };

export function Insights({ organizer }: { organizer: OrganizerDetail }) {
  const { t } = useI18n();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [metric, setMetric] = useState<Metric>('views');
  const stats = useQuery({ queryKey: ['organizer-analytics', organizer.id, Number(days)], queryFn: () => browserApi().organizers.analytics(organizer.id, Number(days)) });
  const totals = stats.data?.totals;
  const events: OrganizerEventStats[] = stats.data?.events ?? [];
  const nothing = totals !== undefined && METRICS.every((m) => totals[m] === 0);

  return (
    <div className="flex flex-col gap-5">
      <Segmented
        label={t('social.organizer.range')}
        value={days}
        onChange={setDays}
        className="self-start"
        items={(['7', '30', '90'] as const).map((d) => ({ id: d, label: t('social.organizer.days', { days: d }) }))}
      />
      {stats.isPending ? (
        <RowsSkeleton rows={3} height="h-28" />
      ) : stats.isError || !totals ? (
        <ErrorState compact onRetry={() => void stats.refetch()} />
      ) : events.length === 0 || nothing ? (
        <EmptyState compact art="no-events" title={t('social.organizer.noData')} body={t('social.organizer.noDataBody')} action={<LinkButton href={`/create?type=event&organizer=${organizer.id}`}>{t('social.organizer.newEvent')}</LinkButton>} />
      ) : (
        <>
          <ul className="stagger grid grid-cols-2 gap-3 md:grid-cols-3">
            {METRICS.map((m) => {
              const Icon = ICONS[m];
              return (
                <li key={m}>
                  <StatTile label={t(LABEL[m])} value={totals[m]} icon={<Icon size={14} aria-hidden="true" />} />
                </li>
              );
            })}
          </ul>
          <section aria-labelledby="funnel" className="rounded-xl bg-raised p-5 shadow-card">
            <h3 id="funnel" className="mb-3 text-subsection">
              {t('social.organizer.funnel')}
            </h3>
            <BarList
              label={t('social.organizer.funnel')}
              tone="violet"
              items={(['impressions', 'views', 'interested', 'going'] as const).map((m) => ({
                id: m,
                label: t(LABEL[m]),
                value: totals[m],
                note: totals.impressions > 0 && m !== 'impressions' ? `${Math.min(100, Math.round((totals[m] / totals.impressions) * 100))}%` : undefined,
              }))}
            />
          </section>
          <section aria-labelledby="by-event" className="rounded-xl bg-raised p-5 shadow-card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 id="by-event" className="text-subsection">
                {t('social.organizer.byEvent')}
              </h3>
              <Select aria-label={t('social.organizer.metric')} value={metric} onChange={(e) => setMetric(e.target.value as Metric)} className="w-auto">
                {METRICS.map((m) => (
                  <option key={m} value={m}>
                    {t(LABEL[m])}
                  </option>
                ))}
              </Select>
            </div>
            <BarList
              label={t('social.organizer.chartLabel', { metric: t(LABEL[metric]) })}
              items={[...events]
                .sort((a, b) => b[metric] - a[metric])
                .slice(0, 10)
                .map((e) => ({ id: e.eventId, label: e.title, value: e[metric], href: e.slug && e.citySlug && e.status !== 'removed' && e.status !== 'draft' ? routes.event(e.citySlug, e.slug) : null }))}
            />
          </section>
        </>
      )}
    </div>
  );
}
