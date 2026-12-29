'use client';

import { formatEventWhen, type AdminEventRow, type EventStatus } from '@irl/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { useDebounced } from '@/features/social/ui/EntitySearch';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { CitySelect, DataTable, FilterBar, FilterSelect, ReasonDialog, SearchBox, useAdminAction, useAdminList, type Column, type ReasonRequest } from './ui';

export const EVENT_STATUS = {
  pending_review: { key: 'admin.events.statusPending', tone: 'violet' },
  published: { key: 'admin.events.statusPublished', tone: 'success' },
  rejected: { key: 'admin.events.statusRejected', tone: 'danger' },
  removed: { key: 'admin.events.statusRemoved', tone: 'danger' },
  cancelled: { key: 'admin.events.statusCancelled', tone: 'danger' },
  completed: { key: 'admin.events.statusCompleted', tone: 'neutral' },
  draft: { key: 'admin.events.statusDraft', tone: 'neutral' },
} as const satisfies Record<EventStatus, { key: string; tone: BadgeTone }>;

const SOURCE_KINDS = ['manual', 'admin', 'partner_api', 'public_feed', 'csv', 'editorial'] as const;
const KIND_LABEL = { manual: 'admin.sources.kindManual', admin: 'admin.sources.kindAdmin', partner_api: 'admin.sources.kindPartner', public_feed: 'admin.sources.kindFeed', csv: 'admin.sources.kindCsv', editorial: 'admin.sources.kindEditorial' } as const;

export function EventList({ initialStatus }: { initialStatus: string }) {
  const { t, locale } = useI18n();
  const { meta } = useMeta();
  const localName = useLocalName();
  const { run } = useAdminAction();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [city, setCity] = useState('');
  const [source, setSource] = useState('');
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const q = useDebounced(search.trim());
  const list = useAdminList(['events', status, q, city, source], (cursor) => browserApi().admin.events({ status: status || undefined, q: q || undefined, city: city || undefined, source: source || undefined, cursor }));

  const act = (event: AdminEventRow, action: 'approve' | 'reject' | 'remove' | 'restore') => {
    const config = {
      approve: { title: 'admin.events.approveTitle', body: 'admin.events.approveBody', label: 'admin.common.approve', done: 'admin.events.approved' },
      reject: { title: 'admin.events.rejectTitle', body: 'admin.events.rejectBody', label: 'admin.common.reject', done: 'admin.events.rejected' },
      remove: { title: 'admin.events.removeTitle', body: 'admin.events.removeBody', label: 'admin.common.remove', done: 'admin.events.removed' },
      restore: { title: 'admin.events.restoreTitle', body: 'admin.events.restoreBody', label: 'admin.common.restore', done: 'admin.events.restored' },
    } as const;
    const c = config[action];
    setReason({
      title: t(c.title, { title: event.title }),
      body: t(c.body),
      confirmLabel: t(c.label),
      danger: action === 'reject' || action === 'remove',
      required: action === 'reject',
      onConfirm: (text) => run(() => browserApi().admin.eventAction(event.id, action, text), t(c.done)),
    });
  };

  const columns: Column<AdminEventRow>[] = [
    {
      key: 'event',
      header: t('admin.featured.event'),
      cell: (e) => {
        const href = e.status === 'published' || e.status === 'completed' || e.status === 'cancelled' ? routes.event(e.citySlug, e.slug) : null;
        const category = meta.categories.find((c) => c.id === e.category.id);
        return (
          <div className="min-w-56 max-w-80">
            {href ? (
              <Link href={href} className="font-extrabold hover:underline">
                {e.title}
              </Link>
            ) : (
              <span className="font-extrabold">{e.title}</span>
            )}
            <span className="block text-caption text-fg-2">{[category ? localName(category.names) : e.category.name, e.venue?.name ?? e.locationName, e.citySlug].filter(Boolean).join(' · ')}</span>
            {e.duplicateOf ? <Badge tone="violet">{t('admin.events.duplicate')}</Badge> : null}
          </div>
        );
      },
    },
    { key: 'when', header: t('admin.events.when'), cell: (e) => <span className="whitespace-nowrap">{formatEventWhen(e.startsAt, e.timezone, locale)}</span> },
    {
      key: 'by',
      header: t('admin.events.createdBy'),
      cell: (e) => (
        <span className="block min-w-28">
          {e.organizer?.name ?? e.createdBy?.displayName ?? e.sourceName ?? '—'}
          {e.sourceName && (e.organizer || e.createdBy) ? <span className="block text-caption text-fg-3">{e.sourceName}</span> : null}
        </span>
      ),
    },
    { key: 'status', header: t('admin.common.status'), cell: (e) => <Badge tone={EVENT_STATUS[e.status].tone}>{t(EVENT_STATUS[e.status].key)}</Badge> },
    { key: 'reports', header: t('admin.common.reports'), cell: (e) => (e.reportCount > 0 ? <Badge tone="danger">{e.reportCount}</Badge> : '0') },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (e) => (
        <div className="flex min-w-40 flex-wrap gap-2">
          {e.status === 'pending_review' || e.status === 'rejected' ? (
            <Button size="sm" onClick={() => act(e, 'approve')}>
              {t('admin.common.approve')}
            </Button>
          ) : null}
          {e.status === 'pending_review' ? (
            <Button size="sm" variant="secondary" onClick={() => act(e, 'reject')}>
              {t('admin.common.reject')}
            </Button>
          ) : null}
          {e.status !== 'removed' ? (
            <LinkButton size="sm" variant="secondary" href={`/admin/events/${e.id}`}>
              {t('admin.common.edit')}
            </LinkButton>
          ) : null}
          {e.status === 'removed' ? (
            <Button size="sm" variant="secondary" onClick={() => act(e, 'restore')}>
              {t('admin.common.restore')}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => act(e, 'remove')}>
              {t('admin.common.remove')}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <FilterBar>
        <SearchBox value={search} onChange={setSearch} placeholder={t('admin.events.searchPlaceholder')} />
        <FilterSelect
          label={t('admin.common.status')}
          value={status}
          onChange={setStatus}
          options={[{ value: '', label: t('admin.common.all') }, ...(Object.keys(EVENT_STATUS) as EventStatus[]).map((s) => ({ value: s, label: t(EVENT_STATUS[s].key) }))]}
        />
        <CitySelect value={city} onChange={setCity} />
        <FilterSelect label={t('admin.common.source')} value={source} onChange={setSource} options={[{ value: '', label: t('admin.common.all') }, ...SOURCE_KINDS.map((k) => ({ value: k, label: t(KIND_LABEL[k]) }))]} />
      </FilterBar>
      <DataTable
        caption={t('admin.events.title')}
        columns={columns}
        rows={list.items}
        rowKey={(e) => e.id}
        state={list}
        empty={status === 'pending_review' && !q ? { title: t('admin.events.queueEmpty'), body: t('admin.events.queueEmptyBody') } : undefined}
      />
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
    </>
  );
}
