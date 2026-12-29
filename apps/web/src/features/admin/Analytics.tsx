'use client';

import type { AnalyticsSummary } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { ErrorState } from '@/components/ui/EmptyState';
import { Field, TextInput } from '@/components/ui/Form';
import { BarList, StatTile, TimeSeries, useNumber } from '@/features/social/ui/Charts';
import { RowsSkeleton } from '@/features/social/ui/Layout';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { AdminHeader, CitySelect, FilterBar, useDateText } from './ui';

const MAX_DAYS = 366;
const DAY = 86_400_000;
const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);

const PEOPLE = ['registeredUsers', 'newUsers', 'dau', 'wau', 'mau'] as const;
const ENGAGEMENT = ['eventsPublished', 'impressions', 'clicks', 'saves', 'shares', 'interested', 'going'] as const;
const PEOPLE_LABEL = { registeredUsers: 'admin.analytics.registeredUsers', newUsers: 'admin.analytics.newUsers', dau: 'admin.analytics.dau', wau: 'admin.analytics.wau', mau: 'admin.analytics.mau' } as const;
const SERIES = [
  { key: 'users', label: 'admin.analytics.activeUsers' },
  { key: 'registrations', label: 'admin.analytics.registrations' },
  { key: 'impressions', label: 'admin.analytics.impressions' },
  { key: 'saves', label: 'admin.analytics.saves' },
  { key: 'interested', label: 'admin.analytics.interested' },
  { key: 'shares', label: 'admin.analytics.shares' },
] as const;

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl bg-raised p-5 shadow-card">
      <h2 className="mb-3 text-subsection">{title}</h2>
      {children}
    </section>
  );
}

function Retention({ rows }: { rows: AnalyticsSummary['retention'] }) {
  const { t } = useI18n();
  const number = useNumber();
  const { date } = useDateText();
  const weeks = [
    ['week1', 'admin.analytics.week1'],
    ['week2', 'admin.analytics.week2'],
    ['week4', 'admin.analytics.week4'],
  ] as const;
  return (
    <div className="overflow-x-auto" role="region" aria-label={t('admin.analytics.retention')} tabIndex={0}>
      <table className="w-full min-w-[420px] text-secondary">
        <thead>
          <tr className="text-caption font-extrabold uppercase text-fg-3">
            <th scope="col" className="py-2 text-start">
              {t('admin.analytics.cohort')}
            </th>
            <th scope="col" className="py-2 text-end">
              {t('admin.analytics.size')}
            </th>
            {weeks.map(([key, label]) => (
              <th key={key} scope="col" className="py-2 text-center">
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.cohortWeek} className="border-t border-line">
              <th scope="row" className="whitespace-nowrap py-2 text-start font-bold">
                {date(row.cohortWeek)}
              </th>
              <td className="tabular py-2 text-end">{number(row.size)}</td>
              {weeks.map(([key]) => {
                const share = row.size > 0 ? Math.min(1, row[key] / row.size) : 0;
                return (
                  <td key={key} className="p-1 text-center">
                    <span className="tabular block rounded-control py-1.5 font-extrabold" style={{ background: `color-mix(in oklab, var(--color-violet) ${Math.round(share * 60)}%, transparent)` }}>
                      {Math.round(share * 100)}%
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Dashboard({ data }: { data: AnalyticsSummary }) {
  const { t } = useI18n();
  const { meta } = useMeta();
  const number = useNumber();
  const none = <p className="text-secondary text-fg-2">{t('admin.analytics.noData')}</p>;
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="people">
        <h2 id="people" className="mb-3 text-subsection">
          {t('admin.analytics.people')}
        </h2>
        <ul className="stagger grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <li className="col-span-2 md:col-span-1 xl:col-span-1">
            <StatTile label={t('admin.analytics.meaningful')} value={data.weeklyMeaningfulUsers} hint={t('admin.analytics.meaningfulHint')} />
          </li>
          {PEOPLE.map((key) => (
            <li key={key}>
              <StatTile label={t(PEOPLE_LABEL[key])} value={data[key]} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="engagement">
        <h2 id="engagement" className="mb-3 text-subsection">
          {t('admin.analytics.engagement')}
        </h2>
        <ul className="stagger grid grid-cols-2 gap-3 md:grid-cols-4">
          {ENGAGEMENT.map((key) => (
            <li key={key}>
              <StatTile label={t(`admin.analytics.${key}`)} value={data[key]} />
            </li>
          ))}
        </ul>
      </section>
      <Card title={t('admin.analytics.daily')}>
        {data.daily.length === 0 ? (
          none
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {SERIES.map((s) => (
              <TimeSeries key={s.key} label={t(s.label)} columns={[t('admin.analytics.day'), t('admin.analytics.value')]} points={data.daily.map((d) => ({ date: d.day.slice(0, 10), value: d[s.key] }))} />
            ))}
          </div>
        )}
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t('admin.analytics.byCity')}>
          {data.newUsersByCity.length === 0 ? none : <BarList label={t('admin.analytics.byCity')} items={data.newUsersByCity.map((c) => ({ id: c.citySlug ?? '-', label: meta.cities.find((m) => m.slug === c.citySlug)?.name ?? c.citySlug ?? '—', value: c.users }))} />}
        </Card>
        <Card title={t('admin.analytics.topEvents')}>
          {data.topEvents.length === 0 ? (
            none
          ) : (
            <BarList
              tone="violet"
              label={t('admin.analytics.topEvents')}
              items={data.topEvents.map((e) => ({ id: e.eventId, label: e.title, value: e.interested, note: `${t('admin.analytics.saves')} ${number(e.saves)} · ${t('admin.analytics.impressions')} ${number(e.impressions)}`, href: `/admin/events/${e.eventId}` }))}
            />
          )}
        </Card>
        <Card title={t('admin.analytics.organizers')}>
          {data.organizerActivity.length === 0 ? (
            none
          ) : (
            <BarList
              label={t('admin.analytics.organizers')}
              items={data.organizerActivity.map((o) => ({ id: o.organizerId, label: o.name, value: o.interested, note: `${t('admin.analytics.published')} ${number(o.eventsPublished)} · ${t('admin.analytics.saves')} ${number(o.saves)}` }))}
            />
          )}
        </Card>
        <Card title={t('admin.analytics.retention')}>{data.retention.length === 0 ? none : <Retention rows={data.retention} />}</Card>
      </div>
    </div>
  );
}

export function Analytics() {
  const { t } = useI18n();
  const [range, setRange] = useState(() => ({ from: isoDay(Date.now() - 29 * DAY), to: isoDay(Date.now()) }));
  const [city, setCity] = useState('');
  const span = (Date.parse(range.to) - Date.parse(range.from)) / DAY;
  const valid = Number.isFinite(span) && span >= 0 && span < MAX_DAYS;
  const stats = useQuery({ queryKey: ['admin', 'analytics', range.from, range.to, city], queryFn: () => browserApi().admin.analytics({ from: range.from, to: range.to, city: city || undefined }), enabled: valid });

  return (
    <>
      <AdminHeader title={t('admin.analytics.title')} subtitle={t('admin.analytics.utcNote')} />
      <FilterBar>
        <Field label={t('admin.analytics.from')} error={valid ? undefined : t('admin.analytics.errorRange')}>
          <TextInput type="date" value={range.from} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        </Field>
        <Field label={t('admin.analytics.to')}>
          <TextInput type="date" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        </Field>
        <CitySelect value={city} onChange={setCity} />
      </FilterBar>
      {!valid ? null : stats.isPending ? (
        <RowsSkeleton rows={4} height="h-32" />
      ) : stats.isError ? (
        <ErrorState compact onRetry={() => void stats.refetch()} />
      ) : (
        <Dashboard data={stats.data} />
      )}
    </>
  );
}
