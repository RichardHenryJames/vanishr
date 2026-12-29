'use client';

import type { EventSourceRow } from '@irl/shared';
import { History, Plus } from 'lucide-react';
import { useState } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorState } from '@/components/ui/EmptyState';
import { Field, Select, Switch, TextInput } from '@/components/ui/Form';
import { ConfirmDialog, InvalidFields } from '@/features/social/ui/ConfirmDialog';
import { fieldErrors } from '@/features/social/lib/errors';
import { LoadMore, RowsSkeleton } from '@/features/social/ui/Layout';
import { TextArea } from '@/features/social/ui/TextArea';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { Importer } from './Importer';
import { AdminHeader, DataTable, FilterBar, FilterSelect, ReasonDialog, useAdminAction, useAdminList, useDateText, type Column, type ReasonRequest } from './ui';

const KINDS = ['manual', 'admin', 'partner_api', 'public_feed', 'csv', 'editorial'] as const;
const KIND = { manual: 'admin.sources.kindManual', admin: 'admin.sources.kindAdmin', partner_api: 'admin.sources.kindPartner', public_feed: 'admin.sources.kindFeed', csv: 'admin.sources.kindCsv', editorial: 'admin.sources.kindEditorial' } as const;
const PERMISSIONS = ['permitted', 'pending', 'unknown'] as const;
type Permission = (typeof PERMISSIONS)[number];
const PERMISSION = { permitted: 'admin.sources.permitted', pending: 'admin.sources.pending', unknown: 'admin.sources.unknown' } as const;

const isKind = (kind: string): kind is (typeof KINDS)[number] => (KINDS as readonly string[]).includes(kind);

interface Values {
  kind: string;
  name: string;
  cityId: string;
  baseUrl: string;
  termsUrl: string;
  licenseNote: string;
  permissionStatus: Permission;
  refresh: string;
  enabled: boolean;
}

function SourceDialog({ source, onClose }: { source: EventSourceRow | null; onClose: () => void }) {
  const { t } = useI18n();
  const { meta } = useMeta();
  const { run } = useAdminAction();
  const [values, setValues] = useState<Values>(() => ({
    kind: source?.kind ?? 'csv',
    name: source?.name ?? '',
    cityId: source?.cityId ?? '',
    baseUrl: source?.baseUrl ?? '',
    termsUrl: source?.termsUrl ?? '',
    licenseNote: source?.licenseNote ?? '',
    permissionStatus: source?.permissionStatus ?? 'unknown',
    refresh: source?.refreshIntervalMinutes ? String(source.refreshIntervalMinutes) : '',
    enabled: source?.enabled ?? false,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (change: Partial<Values>) => setValues((v) => ({ ...v, ...change }));

  const save = async () => {
    const found: Record<string, string> = {};
    const name = values.name.trim();
    if (name.length < 2 || name.length > 80) found.name = t('admin.sources.errorName');
    for (const key of ['baseUrl', 'termsUrl'] as const) if (values[key].trim() && !/^https:\/\/\S+\.\S+$/i.test(values[key].trim())) found[key] = t('admin.sources.errorUrl');
    const refresh = values.refresh.trim() ? Number(values.refresh) : null;
    if (refresh !== null && !(Number.isInteger(refresh) && refresh >= 15 && refresh <= 10_080)) found.refreshIntervalMinutes = t('admin.sources.errorRefresh');
    setErrors(found);
    if (Object.keys(found).length > 0) throw new InvalidFields();

    const enabled = values.permissionStatus === 'permitted' && values.enabled;
    let body: Record<string, unknown>;
    if (source) {
      body = {};
      if (name !== source.name) body.name = name;
      if (values.cityId && values.cityId !== source.cityId) body.cityId = values.cityId;
      // An empty text clears these.
      if (values.baseUrl.trim() !== (source.baseUrl ?? '')) body.baseUrl = values.baseUrl.trim();
      if (values.termsUrl.trim() !== (source.termsUrl ?? '')) body.termsUrl = values.termsUrl.trim();
      if (values.licenseNote.trim() !== (source.licenseNote ?? '')) body.licenseNote = values.licenseNote.trim();
      if (values.permissionStatus !== source.permissionStatus) body.permissionStatus = values.permissionStatus;
      if (refresh !== null && refresh !== source.refreshIntervalMinutes) body.refreshIntervalMinutes = refresh;
      if (enabled !== source.enabled) body.enabled = enabled;
      if (Object.keys(body).length === 0) return;
    } else {
      body = {
        kind: values.kind,
        name,
        cityId: values.cityId || null,
        baseUrl: values.baseUrl.trim() || null,
        termsUrl: values.termsUrl.trim() || null,
        licenseNote: values.licenseNote.trim() || null,
        permissionStatus: values.permissionStatus,
        refreshIntervalMinutes: refresh,
        enabled,
      };
    }
    try {
      await run(() => browserApi().admin.saveSource({ ...body, id: source?.id }), t('admin.sources.saved'));
    } catch (e) {
      setErrors(fieldErrors(e));
      throw e;
    }
  };

  return (
    <ConfirmDialog open onClose={onClose} title={source ? t('admin.sources.editTitle') : t('admin.sources.add')} confirmLabel={t('admin.common.save')} onConfirm={save}>
      <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto pe-1">
        {source ? null : (
          <Field label={t('admin.sources.kind')} error={errors.kind}>
            <Select value={values.kind} onChange={(e) => set({ kind: e.target.value })}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(KIND[k])}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('admin.common.name')} required error={errors.name}>
          <TextInput value={values.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label={t('admin.common.city')} error={errors.cityId}>
          <Select value={values.cityId} onChange={(e) => set({ cityId: e.target.value })}>
            {source?.cityId ? null : <option value="">{source ? '—' : t('admin.common.allCities')}</option>}
            {meta.cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('admin.sources.baseUrl')} error={errors.baseUrl}>
          <TextInput type="url" inputMode="url" placeholder="https://" value={values.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} />
        </Field>
        <Field label={t('admin.sources.termsUrl')} error={errors.termsUrl}>
          <TextInput type="url" inputMode="url" placeholder="https://" value={values.termsUrl} onChange={(e) => set({ termsUrl: e.target.value })} />
        </Field>
        <Field label={t('admin.sources.license')} error={errors.licenseNote}>
          <TextArea rows={3} maxLength={500} value={values.licenseNote} onChange={(e) => set({ licenseNote: e.target.value })} />
        </Field>
        <Field label={t('admin.sources.permission')} error={errors.permissionStatus}>
          <Select value={values.permissionStatus} onChange={(e) => set({ permissionStatus: e.target.value as Permission })}>
            {PERMISSIONS.map((p) => (
              <option key={p} value={p}>
                {t(PERMISSION[p])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('admin.sources.refresh')} error={errors.refreshIntervalMinutes}>
          <TextInput type="number" inputMode="numeric" min={15} max={10080} value={values.refresh} onChange={(e) => set({ refresh: e.target.value })} />
        </Field>
        <Switch checked={values.permissionStatus === 'permitted' && values.enabled} disabled={values.permissionStatus !== 'permitted'} onCheckedChange={(enabled) => set({ enabled })} label={t('admin.sources.enabled')} hint={t('admin.sources.enabledHint')} />
      </div>
    </ConfirmDialog>
  );
}

function RunsDialog({ source, onClose }: { source: EventSourceRow; onClose: () => void }) {
  const { t } = useI18n();
  const { dateTime } = useDateText();
  const runs = useAdminList(['source-runs', source.id], (cursor) => browserApi().admin.sourceRuns(source.id, cursor));
  return (
    <Dialog open onClose={onClose} title={`${t('admin.sources.runs')}: ${source.name}`} actions={<Button variant="secondary" onClick={onClose}>{t('common.close')}</Button>}>
      <div className="max-h-[60dvh] overflow-y-auto">
        {runs.isPending ? (
          <RowsSkeleton rows={3} height="h-14" />
        ) : runs.isError && runs.items.length === 0 ? (
          <ErrorState compact onRetry={() => void runs.refetch()} />
        ) : runs.items.length === 0 ? (
          <p className="py-4 text-center text-secondary text-fg-2">{t('admin.sources.noRuns')}</p>
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-line">
              {runs.items.map((r) => (
                <li key={r.id} className="py-2">
                  <p className="text-meta font-extrabold">{dateTime(r.startedAt)}</p>
                  <p className="text-secondary text-fg-2">{t('admin.sources.runStats', { created: r.created, updated: r.updated, skipped: r.skipped, duplicates: r.duplicates, errors: r.errors })}</p>
                  {r.note ? <p className="text-caption text-fg-3">{r.note}</p> : null}
                </li>
              ))}
            </ul>
            <LoadMore hasMore={runs.hasNextPage} loading={runs.isFetchingNextPage} onMore={() => void runs.fetchNextPage()} />
          </>
        )}
      </div>
    </Dialog>
  );
}

export function Sources() {
  const { t } = useI18n();
  const { dateTime } = useDateText();
  const { run } = useAdminAction();
  const [kind, setKind] = useState('');
  const [permission, setPermission] = useState('');
  const [editing, setEditing] = useState<EventSourceRow | 'new' | null>(null);
  const [history, setHistory] = useState<EventSourceRow | null>(null);
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const list = useAdminList(['sources', kind, permission], (cursor) => browserApi().admin.sources({ kind: kind || undefined, permission: permission || undefined, cursor }));
  const all = useAdminList(['sources', '', ''], (cursor) => browserApi().admin.sources({ cursor }));

  const remove = (source: EventSourceRow) =>
    setReason({
      title: t('admin.sources.deleteTitle', { name: source.name }),
      body: t('admin.sources.deleteBody'),
      confirmLabel: t('admin.common.delete'),
      danger: true,
      noReason: true,
      onConfirm: () => run(() => browserApi().admin.removeSource(source.id), t('admin.sources.deleted')),
    });

  const columns: Column<EventSourceRow>[] = [
    {
      key: 'name',
      header: t('admin.common.name'),
      cell: (s) => (
        <div className="min-w-44 max-w-72">
          <span className="font-extrabold">{s.name}</span>
          <span className="block text-caption text-fg-2">{isKind(s.kind) ? t(KIND[s.kind]) : s.kind}</span>
          {s.baseUrl ? (
            <a href={s.baseUrl} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-caption underline">
              {s.baseUrl}
            </a>
          ) : null}
        </div>
      ),
    },
    { key: 'permission', header: t('admin.sources.permission'), cell: (s) => <Badge tone={s.permissionStatus === 'permitted' ? 'success' : s.permissionStatus === 'pending' ? 'violet' : 'neutral'}>{t(PERMISSION[s.permissionStatus])}</Badge> },
    { key: 'enabled', header: t('admin.common.status'), cell: (s) => <Badge tone={s.enabled ? 'success' : 'neutral'}>{s.enabled ? t('admin.sources.on') : t('admin.sources.off')}</Badge> },
    { key: 'synced', header: t('admin.sources.lastSynced'), cell: (s) => <span className="whitespace-nowrap">{dateTime(s.lastSyncedAt)}</span> },
    { key: 'events', header: t('admin.sources.events'), cell: (s) => <span className="tabular">{s.eventCount}</span> },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (s) => (
        <div className="flex min-w-48 flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing(s)}>
            {t('admin.common.edit')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setHistory(s)} leading={<History size={14} aria-hidden="true" />}>
            {t('admin.sources.runs')}
          </Button>
          <Button size="sm" variant="ghost" disabled={s.eventCount > 0} title={s.eventCount > 0 ? t('admin.sources.deleteBody') : undefined} onClick={() => remove(s)}>
            {t('admin.common.delete')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <AdminHeader
        title={t('admin.sources.title')}
        actions={
          <Button onClick={() => setEditing('new')} leading={<Plus size={18} aria-hidden="true" />}>
            {t('admin.sources.add')}
          </Button>
        }
      />
      <FilterBar>
        <FilterSelect label={t('admin.sources.kind')} value={kind} onChange={setKind} options={[{ value: '', label: t('admin.common.all') }, ...KINDS.map((k) => ({ value: k, label: t(KIND[k]) }))]} />
        <FilterSelect label={t('admin.sources.permission')} value={permission} onChange={setPermission} options={[{ value: '', label: t('admin.common.all') }, ...PERMISSIONS.map((p) => ({ value: p, label: t(PERMISSION[p]) }))]} />
      </FilterBar>
      <DataTable caption={t('admin.sources.title')} columns={columns} rows={list.items} rowKey={(s) => s.id} state={list} />
      <Importer sources={all.items} />
      {editing ? <SourceDialog source={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {history ? <RunsDialog source={history} onClose={() => setHistory(null)} /> : null}
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
    </>
  );
}
