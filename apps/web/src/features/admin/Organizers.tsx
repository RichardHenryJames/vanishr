'use client';

import type { AdminOrganizerRow } from '@irl/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDebounced } from '@/features/social/ui/EntitySearch';
import { OrganizerLogo } from '@/features/social/organizer/OrganizerPublic';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { AdminHeader, DataTable, FilterBar, FilterSelect, ReasonDialog, SearchBox, useAdminAction, useAdminList, useDateText, type Column, type ReasonRequest } from './ui';

const STATUS = {
  pending: { key: 'admin.organizers.statusPending', tone: 'violet' },
  verified: { key: 'admin.organizers.statusVerified', tone: 'success' },
  rejected: { key: 'admin.organizers.statusRejected', tone: 'danger' },
  none: { key: 'admin.organizers.statusNone', tone: 'neutral' },
} as const satisfies Record<AdminOrganizerRow['verificationStatus'], { key: string; tone: BadgeTone }>;

function Evidence({ text }: { text: string | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!text) return <>—</>;
  const long = text.length > 120;
  return (
    <div className="max-w-72">
      <p className={long && !open ? 'line-clamp-2 break-words' : 'whitespace-pre-wrap break-words'}>{text}</p>
      {long ? (
        <button type="button" aria-expanded={open} className="min-h-9 text-caption font-extrabold underline" onClick={() => setOpen((v) => !v)}>
          {open ? t('common.close') : t('admin.common.view')}
        </button>
      ) : null}
    </div>
  );
}

export function Organizers() {
  const { t } = useI18n();
  const { date } = useDateText();
  const { run } = useAdminAction();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('pending');
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const q = useDebounced(search.trim());
  const list = useAdminList(['organizers', status, q], (cursor) => browserApi().admin.organizers({ status, q: q || undefined, cursor }));

  const verify = (o: AdminOrganizerRow) =>
    setReason({
      title: t('admin.organizers.verifyTitle', { name: o.name }),
      body: t('admin.organizers.verifyBody'),
      confirmLabel: t('admin.organizers.verify'),
      label: t('admin.organizers.note'),
      onConfirm: (note) => run(() => browserApi().admin.organizerAction(o.id, 'verify', note), t('admin.organizers.verified')),
    });
  const decline = (o: AdminOrganizerRow) =>
    setReason({
      title: t('admin.organizers.declineTitle', { name: o.name }),
      body: t('admin.organizers.declineBody'),
      confirmLabel: t('admin.organizers.decline'),
      label: t('admin.organizers.note'),
      danger: true,
      required: true,
      onConfirm: (note) => run(() => browserApi().admin.organizerAction(o.id, 'reject', note), t('admin.organizers.declined')),
    });

  const columns: Column<AdminOrganizerRow>[] = [
    {
      key: 'organizer',
      header: t('admin.common.name'),
      cell: (o) => (
        <div className="flex min-w-48 items-center gap-3">
          <OrganizerLogo organizer={o} size={40} />
          <Link href={routes.organizer(o.slug) ?? '#'} className="font-extrabold hover:underline">
            {o.name}
          </Link>
        </div>
      ),
    },
    {
      key: 'owner',
      header: t('admin.common.owner'),
      cell: (o) => (
        <span className="block min-w-28">
          {o.owner.displayName}
          <span className="block text-caption text-fg-3">@{o.owner.username}</span>
        </span>
      ),
    },
    { key: 'status', header: t('admin.common.status'), cell: (o) => <Badge tone={STATUS[o.verificationStatus].tone}>{t(STATUS[o.verificationStatus].key)}</Badge> },
    { key: 'evidence', header: t('admin.organizers.evidence'), cell: (o) => <Evidence text={o.evidence} /> },
    { key: 'requested', header: t('admin.organizers.requested'), cell: (o) => <span className="whitespace-nowrap">{date(o.requestedAt)}</span> },
    { key: 'events', header: t('admin.organizers.eventCount'), cell: (o) => <span className="tabular">{o.eventCount}</span> },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (o) => (
        <div className="flex min-w-40 flex-wrap gap-2">
          {o.verificationStatus !== 'verified' ? (
            <Button size="sm" onClick={() => verify(o)}>
              {t('admin.organizers.verify')}
            </Button>
          ) : (
            '—'
          )}
          {o.verificationStatus === 'pending' ? (
            <Button size="sm" variant="ghost" onClick={() => decline(o)}>
              {t('admin.organizers.decline')}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <>
      <AdminHeader title={t('admin.organizers.title')} />
      <FilterBar>
        <SearchBox value={search} onChange={setSearch} placeholder={t('admin.organizers.searchPlaceholder')} />
        <FilterSelect
          label={t('admin.common.status')}
          value={status}
          onChange={setStatus}
          options={[...(Object.keys(STATUS) as AdminOrganizerRow['verificationStatus'][]).map((s) => ({ value: s, label: t(STATUS[s].key) })), { value: 'all', label: t('admin.common.all') }]}
        />
      </FilterBar>
      <DataTable caption={t('admin.organizers.title')} columns={columns} rows={list.items} rowKey={(o) => o.id} state={list} />
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
    </>
  );
}
