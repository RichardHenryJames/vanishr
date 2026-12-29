'use client';

import type { City, CityStatus } from '@irl/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { ConfirmDialog, InvalidFields } from '@/features/social/ui/ConfirmDialog';
import { fieldErrors } from '@/features/social/lib/errors';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { AdminHeader, DataTable, useAdminAction, useAdminList, type Column } from './ui';

const STATUS = { live: 'admin.cities.statusLive', coming_soon: 'admin.cities.statusSoon', hidden: 'admin.cities.statusHidden' } as const satisfies Record<CityStatus, string>;

interface Values {
  slug: string;
  name: string;
  nameLocal: string;
  countryCode: string;
  timezone: string;
  currency: string;
  locale: string;
  lat: string;
  lng: string;
  radiusKm: string;
  status: CityStatus;
  sortOrder: string;
}

const fromCity = (city: (City & { sortOrder?: number }) | null): Values => ({
  slug: city?.slug ?? '',
  name: city?.name ?? '',
  nameLocal: city?.nameLocal ?? '',
  countryCode: city?.countryCode ?? 'IN',
  timezone: city?.timezone ?? 'Asia/Kolkata',
  currency: city?.currency ?? 'INR',
  locale: city?.locale ?? 'en-IN',
  lat: city ? String(city.center.lat) : '',
  lng: city ? String(city.center.lng) : '',
  radiusKm: city ? String(city.radiusKm) : '30',
  status: city?.status ?? 'coming_soon',
  sortOrder: city?.sortOrder === undefined ? '' : String(city.sortOrder),
});

/** Only the fields the API accepts; `id` and anything unknown are refused by the server. */
function toBody(v: Values): Record<string, unknown> {
  return {
    slug: v.slug.trim(),
    name: v.name.trim(),
    nameLocal: v.nameLocal.trim() || null,
    countryCode: v.countryCode.trim().toUpperCase(),
    timezone: v.timezone.trim(),
    currency: v.currency.trim().toUpperCase(),
    locale: v.locale.trim(),
    center: { lat: Number(v.lat), lng: Number(v.lng) },
    radiusKm: Number(v.radiusKm),
    status: v.status,
    ...(v.sortOrder.trim() ? { sortOrder: Number(v.sortOrder) } : {}),
  };
}

function CityDialog({ city, onClose }: { city: City | null; onClose: () => void }) {
  const { t } = useI18n();
  const { run } = useAdminAction();
  const [values, setValues] = useState(() => fromCity(city));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (change: Partial<Values>) => setValues((v) => ({ ...v, ...change }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!/^[a-z0-9-]{2,24}$/.test(values.slug.trim())) e.slug = t('admin.cities.errorSlug');
    for (const key of ['name', 'timezone', 'currency', 'locale'] as const) if (!values[key].trim()) e[key] = t('admin.common.required');
    if (!/^[A-Za-z]{2}$/.test(values.countryCode.trim())) e.countryCode = t('admin.cities.errorCountry');
    const number = (text: string, min: number, max: number) => text.trim() !== '' && Number.isFinite(Number(text)) && Number(text) >= min && Number(text) <= max;
    if (!number(values.lat, -90, 90)) e.lat = t('admin.cities.errorNumber');
    if (!number(values.lng, -180, 180)) e.lng = t('admin.cities.errorNumber');
    if (!number(values.radiusKm, 1, 200) || !Number.isInteger(Number(values.radiusKm))) e.radiusKm = t('admin.cities.errorNumber');
    if (values.sortOrder.trim() && !(number(values.sortOrder, 0, 100_000) && Number.isInteger(Number(values.sortOrder)))) e.sortOrder = t('admin.cities.errorNumber');
    return e;
  };

  const save = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) throw new InvalidFields();
    const body = toBody(values);
    try {
      await run(() => browserApi().request<City>(city ? 'PATCH' : 'POST', city ? `/v1/admin/cities/${encodeURIComponent(city.id)}` : '/v1/admin/cities', { body }), t('admin.cities.saved'));
    } catch (e) {
      setErrors(fieldErrors(e));
      throw e;
    }
  };

  const input = (key: keyof Values, label: string, props: { hint?: string; type?: string; maxLength?: number; inputMode?: 'decimal' | 'numeric' } = {}) => (
    <Field label={label} hint={props.hint} error={errors[key]}>
      <TextInput type={props.type} inputMode={props.inputMode} maxLength={props.maxLength} value={values[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </Field>
  );

  return (
    <ConfirmDialog open onClose={onClose} title={city ? t('admin.cities.editTitle', { name: city.name }) : t('admin.cities.add')} confirmLabel={t('admin.common.save')} onConfirm={save}>
      <div className="grid max-h-[60dvh] grid-cols-2 gap-3 overflow-y-auto pe-1">
        {input('name', t('admin.common.name'), { maxLength: 80 })}
        {input('nameLocal', t('admin.cities.localName'), { maxLength: 80 })}
        <div className="col-span-2">{input('slug', t('admin.cities.slug'), { hint: t('admin.cities.slugHint'), maxLength: 24 })}</div>
        {input('countryCode', t('admin.cities.countryCode'), { maxLength: 2 })}
        {input('currency', t('admin.cities.currency'), { maxLength: 3 })}
        {input('timezone', t('admin.cities.timezone'))}
        {input('locale', t('admin.cities.locale'))}
        {input('lat', t('admin.cities.lat'), { inputMode: 'decimal' })}
        {input('lng', t('admin.cities.lng'), { inputMode: 'decimal' })}
        {input('radiusKm', t('admin.cities.radius'), { inputMode: 'numeric' })}
        {input('sortOrder', t('admin.cities.order'), { inputMode: 'numeric' })}
        <div className="col-span-2">
          <Field label={t('admin.common.status')} error={errors.status}>
            <Select value={values.status} onChange={(e) => set({ status: e.target.value as CityStatus })}>
              {(Object.keys(STATUS) as CityStatus[]).map((s) => (
                <option key={s} value={s}>
                  {t(STATUS[s])}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </ConfirmDialog>
  );
}

export function Cities() {
  const { t } = useI18n();
  const [editing, setEditing] = useState<City | 'new' | null>(null);
  const list = useAdminList(['cities'], (cursor) => browserApi().admin.cities({ cursor }));

  const columns: Column<City>[] = [
    {
      key: 'name',
      header: t('admin.common.name'),
      cell: (c) => (
        <span className="block min-w-40">
          <span className="font-extrabold">{c.name}</span>
          {c.nameLocal ? <span className="ms-1 text-fg-2">{c.nameLocal}</span> : null}
          <span className="block text-caption text-fg-3">/{c.slug}</span>
        </span>
      ),
    },
    { key: 'status', header: t('admin.common.status'), cell: (c) => <Badge tone={c.status === 'live' ? 'success' : c.status === 'coming_soon' ? 'violet' : 'neutral'}>{t(STATUS[c.status])}</Badge> },
    { key: 'country', header: t('admin.cities.countryCode'), cell: (c) => `${c.countryCode} · ${c.currency}` },
    { key: 'timezone', header: t('admin.cities.timezone'), cell: (c) => c.timezone },
    { key: 'center', header: t('admin.cities.radius'), cell: (c) => <span className="tabular whitespace-nowrap">{`${c.center.lat.toFixed(3)}, ${c.center.lng.toFixed(3)} · ${c.radiusKm}`}</span> },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (c) => (
        <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>
          {t('admin.common.edit')}
        </Button>
      ),
    },
  ];

  return (
    <>
      <AdminHeader
        title={t('admin.cities.title')}
        actions={
          <Button onClick={() => setEditing('new')} leading={<Plus size={18} aria-hidden="true" />}>
            {t('admin.cities.add')}
          </Button>
        }
      />
      <DataTable caption={t('admin.cities.title')} columns={columns} rows={list.items} rowKey={(c) => c.id} state={list} />
      {editing ? <CityDialog city={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
