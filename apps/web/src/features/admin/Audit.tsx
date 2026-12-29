'use client';

import type { AuditEntry } from '@irl/shared';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useDebounced } from '@/features/social/ui/EntitySearch';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { AdminHeader, DataTable, FilterBar, FilterSelect, useAdminList, useDateText, type Column } from './ui';

const TARGETS = ['user', 'event', 'venue', 'organizer', 'community', 'report', 'city', 'source', 'collection', 'featured'];

const describe = (meta: AuditEntry['meta']) =>
  Object.entries(meta ?? {})
    .map(([key, value]) => `${key}: ${typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}`)
    .join(' · ');

export function Audit() {
  const { t } = useI18n();
  const { dateTime } = useDateText();
  const toast = useToast();
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const search = useDebounced(action.trim());
  const list = useAdminList(['audit', search, targetType], (cursor) => browserApi().admin.audit({ action: search || undefined, targetType: targetType || undefined, cursor }));

  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      toast({ tone: 'success', title: t('admin.common.idCopied') });
    } catch {
      toast({ tone: 'error', title: t('social.common.shareFailed') });
    }
  };

  const columns: Column<AuditEntry>[] = [
    { key: 'when', header: t('admin.audit.when'), cell: (a) => <time dateTime={a.createdAt} className="whitespace-nowrap">{dateTime(a.createdAt)}</time> },
    { key: 'actor', header: t('admin.audit.actor'), cell: (a) => (a.actor ? <span className="whitespace-nowrap">@{a.actor.username}</span> : t('admin.audit.system')) },
    { key: 'action', header: t('admin.audit.action'), cell: (a) => <code className="rounded bg-sunken px-1.5 py-0.5 text-caption font-bold">{a.action}</code> },
    {
      key: 'target',
      header: t('admin.audit.target'),
      cell: (a) =>
        a.targetId ? (
          <span className="flex items-center gap-1 whitespace-nowrap">
            {a.targetType} <code className="text-caption text-fg-3">{a.targetId.slice(0, 8)}</code>
            <IconButton label={t('admin.common.copyId')} onClick={() => void copy(a.targetId ?? '')}>
              <Copy size={14} aria-hidden="true" />
            </IconButton>
          </span>
        ) : (
          (a.targetType ?? '—')
        ),
    },
    { key: 'details', header: t('admin.audit.details'), cell: (a) => <span className="block max-w-96 break-words text-caption text-fg-2">{describe(a.meta) || '—'}</span> },
  ];

  return (
    <>
      <AdminHeader title={t('admin.audit.title')} />
      <FilterBar>
        <div className="min-w-52 flex-1">
          <TextInput type="search" aria-label={t('admin.audit.actionFilter')} placeholder={t('admin.audit.actionFilter')} value={action} autoCapitalize="none" onChange={(e) => setAction(e.target.value)} />
        </div>
        <FilterSelect label={t('admin.audit.targetType')} value={targetType} onChange={setTargetType} options={[{ value: '', label: t('admin.common.all') }, ...TARGETS.map((v) => ({ value: v, label: v }))]} />
      </FilterBar>
      <DataTable caption={t('admin.audit.title')} columns={columns} rows={list.items} rowKey={(a) => a.id} state={list} />
    </>
  );
}
