'use client';

import type { FeaturedSlot } from '@irl/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Select, TextInput } from '@/components/ui/Form';
import { ConfirmDialog, InvalidFields } from '@/features/social/ui/ConfirmDialog';
import { EntitySearch } from '@/features/social/ui/EntitySearch';
import { fieldErrors } from '@/features/social/lib/errors';
import { isoToZoned, zonedToIso } from '@/features/social/lib/time';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { CitySelect, DataTable, FilterBar, ReasonDialog, useAdminAction, useAdminList, useDateText, type Column, type ReasonRequest } from './ui';

const toLocal = (iso: string | null, timezone: string) => {
  const { date, time } = isoToZoned(iso, timezone);
  return date ? `${date}T${time}` : '';
};
const fromLocal = (value: string, timezone: string) => {
  const [date = '', time = ''] = value.split('T');
  return zonedToIso(date, time.slice(0, 5), timezone);
};

/** Add a slot (`slot` null) or change when and where in line an existing one shows. */
function SlotDialog({ slot, onClose }: { slot: FeaturedSlot | null; onClose: () => void }) {
  const { t } = useI18n();
  const { meta, city } = useMeta();
  const { run } = useAdminAction();
  const [cityId, setCityId] = useState(slot?.cityId ?? city.id);
  const chosenCity = meta.cities.find((c) => c.id === cityId) ?? city;
  const [event, setEvent] = useState<{ id: string; title: string } | null>(slot ? slot.event : null);
  const [starts, setStarts] = useState(() => toLocal(slot?.startsAt ?? null, chosenCity.timezone));
  const [ends, setEnds] = useState(() => toLocal(slot?.endsAt ?? null, chosenCity.timezone));
  const [position, setPosition] = useState(String(slot?.position ?? 0));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = async () => {
    const startsAt = starts ? fromLocal(starts, chosenCity.timezone) : null;
    const endsAt = ends ? fromLocal(ends, chosenCity.timezone) : null;
    const order = Number(position);
    const found: Record<string, string> = {};
    if (!event) found.eventId = t('admin.featured.errorEvent');
    if (!endsAt || Date.parse(endsAt) <= Date.now() || (startsAt && endsAt <= startsAt)) found.endsAt = t('admin.featured.errorEnds');
    if (!Number.isInteger(order) || order < 0 || order > 50) found.position = t('admin.featured.errorPosition');
    setErrors(found);
    if (Object.keys(found).length > 0 || !event || !endsAt) throw new InvalidFields();
    try {
      if (slot) await run(() => browserApi().admin.updateFeatured(slot.id, { startsAt: startsAt ?? undefined, endsAt, position: order }), t('admin.common.saved'));
      else await run(() => browserApi().admin.addFeatured({ cityId, eventId: event.id, startsAt: startsAt ?? new Date().toISOString(), endsAt, position: order }), t('admin.featured.added'));
    } catch (e) {
      setErrors(fieldErrors(e));
      throw e;
    }
  };

  return (
    <ConfirmDialog open onClose={onClose} title={slot ? t('admin.featured.editTitle') : t('admin.featured.add')} confirmLabel={slot ? t('admin.common.save') : t('admin.common.add')} onConfirm={save}>
      <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto pe-1">
        {slot ? (
          <p className="text-body font-extrabold">{slot.event.title}</p>
        ) : (
          <>
            <Field label={t('admin.common.city')}>
              <Select
                value={cityId}
                onChange={(e) => {
                  setCityId(e.target.value);
                  setEvent(null);
                }}
              >
                {meta.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            {event ? (
              <div className="flex items-center justify-between gap-2 rounded-card bg-accent-soft p-3">
                <p className="min-w-0 truncate text-body font-extrabold">{event.title}</p>
                <Button size="sm" variant="secondary" onClick={() => setEvent(null)}>
                  {t('social.common.change')}
                </Button>
              </div>
            ) : (
              <div>
                <p className="mb-2 text-meta font-extrabold">{t('admin.featured.chooseEvent')}</p>
                <EntitySearch citySlug={chosenCity.slug} kinds={['event']} onPick={(picked) => picked.type === 'event' && setEvent({ id: picked.event.id, title: picked.event.title })} />
              </div>
            )}
            {errors.eventId ? (
              <p role="alert" className="text-caption font-bold text-danger">
                {errors.eventId}
              </p>
            ) : null}
          </>
        )}
        <Field label={t('admin.featured.starts')} error={errors.startsAt}>
          <TextInput type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
        </Field>
        <Field label={t('admin.featured.ends')} required error={errors.endsAt}>
          <TextInput type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </Field>
        <Field label={t('admin.featured.position')} error={errors.position}>
          <TextInput type="number" min={0} max={50} inputMode="numeric" value={position} onChange={(e) => setPosition(e.target.value)} />
        </Field>
      </div>
    </ConfirmDialog>
  );
}

export function Featured() {
  const { t } = useI18n();
  const { dateTime } = useDateText();
  const { run } = useAdminAction();
  const [city, setCity] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const [editing, setEditing] = useState<FeaturedSlot | 'new' | null>(null);
  const [reason, setReason] = useState<ReasonRequest | null>(null);
  const list = useAdminList(['featured', city, activeOnly], (cursor) => browserApi().admin.featured({ city: city || undefined, active: activeOnly || undefined, cursor }));

  const remove = (slot: FeaturedSlot) =>
    setReason({
      title: t('admin.featured.removeTitle', { title: slot.event.title }),
      body: t('admin.featured.removeBody'),
      confirmLabel: t('admin.featured.removeAction'),
      danger: true,
      noReason: true,
      onConfirm: () => run(() => browserApi().admin.removeFeatured(slot.id), t('admin.featured.removed')),
    });

  const columns: Column<FeaturedSlot>[] = [
    {
      key: 'event',
      header: t('admin.featured.event'),
      cell: (s) => (
        <Link href={routes.event(s.citySlug, s.event.slug) ?? '#'} className="block min-w-52 font-extrabold hover:underline">
          {s.event.title}
        </Link>
      ),
    },
    { key: 'city', header: t('admin.common.city'), cell: (s) => s.citySlug },
    { key: 'position', header: '#', cell: (s) => <span className="tabular">{s.position}</span> },
    { key: 'starts', header: t('admin.featured.starts'), cell: (s) => <span className="whitespace-nowrap">{dateTime(s.startsAt)}</span> },
    { key: 'ends', header: t('admin.featured.ends'), cell: (s) => <span className="whitespace-nowrap">{dateTime(s.endsAt)}</span> },
    { key: 'active', header: t('admin.common.status'), cell: (s) => <Badge tone={s.active ? 'success' : 'neutral'}>{s.active ? t('admin.featured.active') : t('admin.featured.inactive')}</Badge> },
    {
      key: 'actions',
      header: t('admin.common.actions'),
      cell: (s) => (
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing(s)}>
            {t('admin.common.edit')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => remove(s)}>
            {t('admin.featured.removeAction')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <FilterBar>
        <CitySelect value={city} onChange={setCity} />
        <Checkbox checked={activeOnly} onCheckedChange={setActiveOnly}>
          {t('admin.featured.activeOnly')}
        </Checkbox>
        <Button className="ms-auto" onClick={() => setEditing('new')} leading={<Plus size={18} aria-hidden="true" />}>
          {t('admin.featured.add')}
        </Button>
      </FilterBar>
      <DataTable caption={t('admin.events.viewFeatured')} columns={columns} rows={list.items} rowKey={(s) => s.id} state={list} empty={{ title: t('admin.featured.empty') }} />
      {editing ? <SlotDialog slot={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ReasonDialog request={reason} onClose={() => setReason(null)} />
    </>
  );
}
