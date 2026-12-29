'use client';

import type { AdminVenueRow } from '@irl/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { ConfirmDialog, InvalidFields } from '@/features/social/ui/ConfirmDialog';
import { useDebounced } from '@/features/social/ui/EntitySearch';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { AdminHeader, CitySelect, DataTable, FilterBar, FilterSelect, SearchBox, useAdminAction, useAdminList, useDateText, type Column } from './ui';

const STATUS = {
  active: { key: 'admin.venues.statusActive', tone: 'success' },
  pending_review: { key: 'admin.venues.statusPending', tone: 'violet' },
  hidden: { key: 'admin.venues.statusHidden', tone: 'danger' },
} as const satisfies Record<AdminVenueRow['status'], { key: string; tone: BadgeTone }>;

const SOURCE = {
  user: 'admin.venues.sourceUser',
  admin: 'admin.venues.sourceAdmin',
  osm: 'admin.venues.sourceOsm',
  curated: 'admin.venues.sourceCurated',
  demo: 'admin.venues.sourceDemo',
} as const satisfies Record<AdminVenueRow['source'], string>;

function EditDialog({ venue, onClose }: { venue: AdminVenueRow; onClose: () => void }) {
  const { t } = useI18n();
  const { meta } = useMeta();
  const localName = useLocalName();
  const { run } = useAdminAction();
  const [name, setName] = useState(venue.name);
  const [type, setType] = useState(venue.venueType);
  const [error, setError] = useState<string>();
  const changed = name.trim() !== venue.name || type !== venue.venueType;

  const save = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 120) {
      setError(t('admin.venues.errorName'));
      throw new InvalidFields();
    }
    await run(() => browserApi().admin.editVenue(venue.id, { name: trimmed !== venue.name ? trimmed : undefined, venueType: type !== venue.venueType ? type : undefined }), t('admin.venues.updated'));
  };

  return (
    <ConfirmDialog open onClose={onClose} title={t('admin.venues.editTitle')} confirmLabel={t('admin.common.save')} disabled={!changed} onConfirm={save}>
      <div className="flex flex-col gap-3">
        <Field label={t('admin.common.name')} error={error}>
          <TextInput value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('admin.venues.placeType')}>
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            {meta.venueTypes.map((v) => (
              <option key={v.id} value={v.id}>
                {localName(v.names)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </ConfirmDialog>
  );
}

export function Venues({ initialStatus }: { initialStatus: string }) {
  const { t } = useI18n();
  const { meta } = useMeta();
  const localName = useLocalName();
  const { date } = useDateText();
  const { attempt } = useAdminAction();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [city, setCity] = useState('');
  const [source, setSource] = useState('');
  const [type, setType] = useState('');
  const [editing, setEditing] = useState<AdminVenueRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const q = useDebounced(search.trim());
  const list = useAdminList(['venues', status, q, city, source, type], (cursor) =>
    browserApi().admin.venues({ status: status || undefined, q: q || undefined, city: city || undefined, source: source || undefined, type: type || undefined, cursor }),
  );

  const act = async (venue: AdminVenueRow, action: 'approve' | 'hide') => {
    setBusy(venue.id);
    await attempt(() => browserApi().admin.venueAction(venue.id, action), action === 'approve' ? t('admin.venues.shown') : t('admin.venues.hidden'));
    setBusy(null);
  };

  const typeName = (id: string) => {
    const found = meta.venueTypes.find((v) => v.id === id);
    return found ? localName(found.names) : id;
  };

  const columns: Column<AdminVenueRow>[] = [
    {
      key: 'name',
      header: t('admin.common.name'),
      cell: (v) => {
        const href = v.status === 'active' ? routes.venue(v.citySlug, v.slug) : null;
        return (
          <div className="min-w-52 max-w-80">
            {href ? (
              <Link href={href} className="font-extrabold hover:underline">
                {v.name}
              </Link>
            ) : (
              <span className="font-extrabold">{v.name}</span>
            )}
            <span className="block text-caption text-fg-2">{[typeName(v.venueType), v.locality ?? v.address, v.citySlug].filter(Boolean).join(' · ')}</span>
          </div>
        );
      },
    },
    { key: 'source', header: t('admin.common.source'), cell: (v) => t(SOURCE[v.source]) },
    { key: 'status', header: t('admin.common.status'), cell: (v) => <Badge tone={STATUS[v.status].tone}>{t(STATUS[v.status].key)}</Badge> },
    { key: 'reports', header: t('admin.common.reports'), cell: (v) => (v.reportCount > 0 ? <Badge tone="danger">{v.reportCount}</Badge> : '0') },
    {
      key: 'created',
      header: t('admin.common.created'),
      cell: (v) => (
        <span className="whitespace-nowrap">
          {date(v.createdAt)}
          {v.createdBy ? <span className="block text-caption text-fg-3">@{v.createdBy.username}</span> : null}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (v) => (
        <div className="flex min-w-40 flex-wrap gap-2">
          {v.status !== 'active' ? (
            <Button size="sm" loading={busy === v.id} onClick={() => void act(v, 'approve')}>
              {t('admin.venues.show')}
            </Button>
          ) : null}
          {v.status !== 'hidden' ? (
            <Button size="sm" variant="ghost" disabled={busy === v.id} onClick={() => void act(v, 'hide')}>
              {t('admin.common.hide')}
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" onClick={() => setEditing(v)}>
            {t('admin.common.edit')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <AdminHeader title={t('admin.venues.title')} />
      <FilterBar>
        <SearchBox value={search} onChange={setSearch} placeholder={t('admin.venues.searchPlaceholder')} />
        <FilterSelect label={t('admin.common.status')} value={status} onChange={setStatus} options={[{ value: '', label: t('admin.common.all') }, ...(Object.keys(STATUS) as AdminVenueRow['status'][]).map((s) => ({ value: s, label: t(STATUS[s].key) }))]} />
        <CitySelect value={city} onChange={setCity} />
        <FilterSelect label={t('admin.common.source')} value={source} onChange={setSource} options={[{ value: '', label: t('admin.common.all') }, ...(Object.keys(SOURCE) as AdminVenueRow['source'][]).map((s) => ({ value: s, label: t(SOURCE[s]) }))]} />
        <FilterSelect label={t('admin.venues.placeType')} value={type} onChange={setType} options={[{ value: '', label: t('admin.venues.allTypes') }, ...meta.venueTypes.map((v) => ({ value: v.id, label: localName(v.names) }))]} />
      </FilterBar>
      <DataTable caption={t('admin.venues.title')} columns={columns} rows={list.items} rowKey={(v) => v.id} state={list} />
      {editing ? <EditDialog venue={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
