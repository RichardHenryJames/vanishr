'use client';

import type { AdminCommunityRow } from '@irl/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDebounced } from '@/features/social/ui/EntitySearch';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { AdminHeader, CitySelect, DataTable, FilterBar, FilterSelect, ReasonDialog, SearchBox, useAdminAction, useAdminList, useDateText, type Column, type ReasonRequest } from './ui';

const STATUS = {
  active: { key: 'admin.communities.statusActive', tone: 'success' },
  pending_review: { key: 'admin.communities.statusPending', tone: 'violet' },
  hidden: { key: 'admin.communities.statusHidden', tone: 'neutral' },
  removed: { key: 'admin.communities.statusRemoved', tone: 'danger' },
} as const satisfies Record<AdminCommunityRow['status'], { key: string; tone: BadgeTone }>;

export function Communities({ initialStatus }: { initialStatus: string }) {
  const { t } = useI18n();
  const { date } = useDateText();
  const { run } = useAdminAction();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [city, setCity] = useState('');
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const q = useDebounced(search.trim());
  const list = useAdminList(['communities', status, q, city], (cursor) => browserApi().admin.communities({ status: status || undefined, q: q || undefined, city: city || undefined, cursor }));

  const act = (c: AdminCommunityRow, action: 'approve' | 'hide' | 'remove') => {
    const config = {
      approve: { title: 'admin.communities.approveTitle', body: undefined, label: 'admin.common.approve', done: 'admin.communities.approved' },
      hide: { title: 'admin.communities.hideTitle', body: 'admin.communities.hideBody', label: 'admin.common.hide', done: 'admin.communities.hidden' },
      remove: { title: 'admin.communities.removeTitle', body: 'admin.communities.removeBody', label: 'admin.common.remove', done: 'admin.communities.removed' },
    } as const;
    const k = config[action];
    setReason({
      title: t(k.title, { name: c.name }),
      body: k.body ? t(k.body) : undefined,
      confirmLabel: t(k.label),
      danger: action !== 'approve',
      noReason: true,
      onConfirm: () => run(() => browserApi().admin.communityAction(c.id, action), t(k.done)),
    });
  };

  const columns: Column<AdminCommunityRow>[] = [
    {
      key: 'name',
      header: t('admin.common.name'),
      cell: (c) => {
        const href = c.status === 'active' ? routes.community(c.citySlug, c.slug) : null;
        return (
          <div className="min-w-48 max-w-80">
            {href ? (
              <Link href={href} className="font-extrabold hover:underline">
                {c.name}
              </Link>
            ) : (
              <span className="font-extrabold">{c.name}</span>
            )}
            <span className="block text-caption text-fg-2">{[t(`admin.communities.${c.visibility}`), c.citySlug, date(c.createdAt)].join(' · ')}</span>
          </div>
        );
      },
    },
    {
      key: 'owner',
      header: t('admin.common.owner'),
      cell: (c) =>
        c.owner ? (
          <span className="block min-w-28">
            {c.owner.displayName}
            <span className="block text-caption text-fg-3">@{c.owner.username}</span>
          </span>
        ) : (
          '—'
        ),
    },
    { key: 'members', header: t('admin.communities.members'), cell: (c) => <span className="tabular">{c.memberCount}</span> },
    { key: 'status', header: t('admin.common.status'), cell: (c) => <Badge tone={STATUS[c.status].tone}>{t(STATUS[c.status].key)}</Badge> },
    { key: 'reports', header: t('admin.common.reports'), cell: (c) => (c.reportCount > 0 ? <Badge tone="danger">{c.reportCount}</Badge> : '0') },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (c) => (
        <div className="flex min-w-40 flex-wrap gap-2">
          {c.status === 'pending_review' || c.status === 'hidden' ? (
            <Button size="sm" onClick={() => act(c, 'approve')}>
              {t('admin.common.approve')}
            </Button>
          ) : null}
          {c.status === 'active' || c.status === 'pending_review' ? (
            <Button size="sm" variant="secondary" onClick={() => act(c, 'hide')}>
              {t('admin.common.hide')}
            </Button>
          ) : null}
          {c.status !== 'removed' ? (
            <Button size="sm" variant="ghost" onClick={() => act(c, 'remove')}>
              {t('admin.common.remove')}
            </Button>
          ) : (
            '—'
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <AdminHeader title={t('admin.communities.title')} />
      <FilterBar>
        <SearchBox value={search} onChange={setSearch} placeholder={t('admin.communities.searchPlaceholder')} />
        <FilterSelect label={t('admin.common.status')} value={status} onChange={setStatus} options={[{ value: '', label: t('admin.common.all') }, ...(Object.keys(STATUS) as AdminCommunityRow['status'][]).map((s) => ({ value: s, label: t(STATUS[s].key) }))]} />
        <CitySelect value={city} onChange={setCity} />
      </FilterBar>
      <DataTable caption={t('admin.communities.title')} columns={columns} rows={list.items} rowKey={(c) => c.id} state={list} />
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
    </>
  );
}
