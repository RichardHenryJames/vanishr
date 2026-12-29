'use client';

import type { AdminCollection, CommunitySummary, ImageRef } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { Badge } from '@/components/ui/Badge';
import { Button, IconButton } from '@/components/ui/Button';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { ConfirmDialog, InvalidFields } from '@/features/social/ui/ConfirmDialog';
import { EntitySearch, useDebounced } from '@/features/social/ui/EntitySearch';
import { ImageUploader } from '@/features/social/ui/ImageUploader';
import { fieldErrors } from '@/features/social/lib/errors';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { AdminHeader, CitySelect, DataTable, FilterBar, FilterSelect, ReasonDialog, useAdminAction, useAdminList, useDateText, type Column, type ReasonRequest } from './ui';

const MAX_ITEMS = 30;
type Item = AdminCollection['items'][number];

function CommunitySearch({ citySlug, exclude, onPick }: { citySlug: string; exclude: string[]; onPick: (community: CommunitySummary) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState('');
  const q = useDebounced(value.trim());
  const results = useQuery({ queryKey: ['collection-communities', citySlug, q], queryFn: () => browserApi().communities.list({ city: citySlug, q: q || undefined }), staleTime: 60_000 });
  return (
    <div className="flex flex-col gap-2">
      <TextInput type="search" aria-label={t('admin.collections.searchCommunities')} placeholder={t('admin.collections.searchCommunities')} value={value} onChange={(e) => setValue(e.target.value)} />
      <ul aria-live="polite" className="max-h-44 overflow-y-auto">
        {(results.data?.items ?? [])
          .filter((c) => !exclude.includes(c.id))
          .slice(0, 8)
          .map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)} className="press flex min-h-11 w-full items-center justify-between gap-2 rounded-control px-2 text-start hover:bg-sunken">
                <span className="truncate text-secondary font-bold">{c.name}</span>
                <Plus size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}

function CollectionDialog({ collection, onClose }: { collection: AdminCollection | null; onClose: () => void }) {
  const { t } = useI18n();
  const { meta, city } = useMeta();
  const { run } = useAdminAction();
  const [cityId, setCityId] = useState(collection?.cityId ?? city.id);
  const [title, setTitle] = useState(collection?.title ?? '');
  const [subtitle, setSubtitle] = useState(collection?.subtitle ?? '');
  const [cover, setCover] = useState<ImageRef | null>(null);
  const [coverId, setCoverId] = useState(collection?.coverImageId ?? null);
  const [position, setPosition] = useState(String(collection?.position ?? 0));
  const [status, setStatus] = useState(collection?.status ?? 'draft');
  const [items, setItems] = useState<Item[]>(collection?.items ?? []);
  const [adding, setAdding] = useState<'places' | 'communities' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const citySlug = meta.cities.find((c) => c.id === cityId)?.slug ?? city.slug;
  const chosen = items.map((i) => i.id);

  const add = (item: Item) => {
    setItems((list) => (list.length < MAX_ITEMS && !list.some((i) => i.id === item.id) ? [...list, item] : list));
  };
  const move = (index: number, step: -1 | 1) =>
    setItems((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      if (item) next.splice(index + step, 0, item);
      return next;
    });

  const save = async () => {
    const found: Record<string, string> = {};
    const name = title.trim();
    if (name.length < 2 || name.length > 80) found.title = t('admin.collections.errorTitle');
    if (subtitle.trim().length > 160) found.subtitle = t('admin.collections.errorSubtitle');
    const order = Number(position);
    if (!Number.isInteger(order) || order < 0 || order > 1000) found.position = t('admin.cities.errorNumber');
    setErrors(found);
    if (Object.keys(found).length > 0) throw new InvalidFields();
    const body = { cityId, title: name, subtitle: subtitle.trim() || null, coverImageId: coverId, position: order, status, items: items.map((i) => ({ type: i.type, id: i.id })) };
    try {
      await run(
        () => browserApi().request(collection ? 'PATCH' : 'POST', collection ? `/v1/admin/collections/${encodeURIComponent(collection.id)}` : '/v1/admin/collections', { body }),
        t('admin.collections.saved'),
      );
    } catch (e) {
      setErrors(fieldErrors(e));
      throw e;
    }
  };

  return (
    <ConfirmDialog open onClose={onClose} title={collection ? t('admin.collections.editTitle') : t('admin.collections.add')} confirmLabel={t('admin.common.save')} onConfirm={save}>
      <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto pe-1">
        <Field label={t('admin.common.city')} error={errors.cityId}>
          <Select
            value={cityId}
            disabled={collection !== null}
            onChange={(e) => {
              setCityId(e.target.value);
              setItems([]);
            }}
          >
            {meta.cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('admin.collections.name')} required error={errors.title}>
          <TextInput value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('admin.collections.subtitle')} error={errors.subtitle}>
          <TextInput value={subtitle} maxLength={160} onChange={(e) => setSubtitle(e.target.value)} />
        </Field>
        <div className="max-w-60">
          <ImageUploader
            label={t('admin.collections.cover')}
            aspect={16 / 9}
            value={cover}
            onChange={(image) => {
              setCover(image);
              setCoverId(image?.id ?? null);
            }}
            error={errors.coverImageId}
          />
          {!cover && coverId ? (
            <Button size="sm" variant="ghost" onClick={() => setCoverId(null)}>
              {t('social.upload.remove')}
            </Button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('admin.collections.position')} error={errors.position}>
            <TextInput type="number" min={0} max={1000} inputMode="numeric" value={position} onChange={(e) => setPosition(e.target.value)} />
          </Field>
          <Field label={t('admin.common.status')} error={errors.status}>
            <Select value={status} onChange={(e) => setStatus(e.target.value as AdminCollection['status'])}>
              <option value="draft">{t('admin.collections.draft')}</option>
              <option value="published">{t('admin.collections.published')}</option>
            </Select>
          </Field>
        </div>
        <div>
          <p className="text-meta font-extrabold">
            {t('admin.collections.items')} ({items.length}/{MAX_ITEMS})
          </p>
          {errors.items ? (
            <p role="alert" className="text-caption font-bold text-danger">
              {errors.items}
            </p>
          ) : null}
          <ol className="mt-1 flex flex-col gap-1">
            {items.map((item, i) => {
              const label = item.title ?? t('admin.collections.missing');
              return (
                <li key={item.id} className="flex items-center gap-1 rounded-control bg-surface ps-3">
                  <span className="min-w-0 flex-1 truncate text-secondary font-bold">{label}</span>
                  <IconButton label={t('admin.collections.moveUp', { title: label })} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={16} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t('admin.collections.moveDown', { title: label })} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={16} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t('admin.collections.removeItem', { title: label })} onClick={() => setItems((list) => list.filter((x) => x.id !== item.id))}>
                    <X size={16} aria-hidden="true" />
                  </IconButton>
                </li>
              );
            })}
          </ol>
          {items.length < MAX_ITEMS ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" aria-expanded={adding === 'places'} onClick={() => setAdding(adding === 'places' ? null : 'places')}>
                {t('admin.collections.addItem')}
              </Button>
              <Button size="sm" variant="secondary" aria-expanded={adding === 'communities'} onClick={() => setAdding(adding === 'communities' ? null : 'communities')}>
                {t('admin.collections.addCommunity')}
              </Button>
            </div>
          ) : null}
          {adding === 'places' ? (
            <div className="mt-2">
              <EntitySearch
                citySlug={citySlug}
                exclude={chosen}
                onPick={(picked) => add(picked.type === 'event' ? { type: 'event', id: picked.event.id, title: picked.event.title } : { type: 'venue', id: picked.venue.id, title: picked.venue.name })}
              />
            </div>
          ) : null}
          {adding === 'communities' ? (
            <div className="mt-2">
              <CommunitySearch citySlug={citySlug} exclude={chosen} onPick={(c) => add({ type: 'community', id: c.id, title: c.name })} />
            </div>
          ) : null}
        </div>
      </div>
    </ConfirmDialog>
  );
}

export function Collections() {
  const { t, tn } = useI18n();
  const { date } = useDateText();
  const { run } = useAdminAction();
  const [city, setCity] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<AdminCollection | 'new' | null>(null);
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const list = useAdminList(['collections', city, status], (cursor) => browserApi().admin.collections({ city: city || undefined, status: status || undefined, cursor }));

  const remove = (c: AdminCollection) =>
    setReason({
      title: t('admin.collections.deleteTitle', { title: c.title }),
      body: t('admin.collections.deleteBody'),
      confirmLabel: t('admin.common.delete'),
      danger: true,
      noReason: true,
      onConfirm: () => run(() => browserApi().admin.removeCollection(c.id), t('admin.collections.deleted')),
    });

  const columns: Column<AdminCollection>[] = [
    {
      key: 'title',
      header: t('admin.collections.name'),
      cell: (c) => (
        <div className="min-w-48 max-w-80">
          <span className="font-extrabold">{c.title}</span>
          {c.subtitle ? <span className="block text-caption text-fg-2">{c.subtitle}</span> : null}
        </div>
      ),
    },
    { key: 'city', header: t('admin.common.city'), cell: (c) => c.citySlug },
    { key: 'items', header: t('admin.collections.items'), cell: (c) => <span className="whitespace-nowrap">{tn('admin.collections.itemCount', c.items.length)}</span> },
    { key: 'position', header: '#', cell: (c) => <span className="tabular">{c.position}</span> },
    { key: 'status', header: t('admin.common.status'), cell: (c) => <Badge tone={c.status === 'published' ? 'success' : 'neutral'}>{c.status === 'published' ? t('admin.collections.published') : t('admin.collections.draft')}</Badge> },
    { key: 'created', header: t('admin.common.created'), cell: (c) => <span className="whitespace-nowrap">{date(c.createdAt)}</span> },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (c) => (
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>
            {t('admin.common.edit')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => remove(c)}>
            {t('admin.common.delete')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <AdminHeader
        title={t('admin.collections.title')}
        actions={
          <Button onClick={() => setEditing('new')} leading={<Plus size={18} aria-hidden="true" />}>
            {t('admin.collections.add')}
          </Button>
        }
      />
      <FilterBar>
        <CitySelect value={city} onChange={setCity} />
        <FilterSelect label={t('admin.common.status')} value={status} onChange={setStatus} options={[{ value: '', label: t('admin.common.all') }, { value: 'draft', label: t('admin.collections.draft') }, { value: 'published', label: t('admin.collections.published') }]} />
      </FilterBar>
      <DataTable caption={t('admin.collections.title')} columns={columns} rows={list.items} rowKey={(c) => c.id} state={list} empty={{ title: t('admin.collections.empty') }} />
      {editing ? <CollectionDialog collection={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
    </>
  );
}
