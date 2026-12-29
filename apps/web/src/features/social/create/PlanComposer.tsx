'use client';

import { formatEventWhen, type EventCard, type ImageRef, type PlanInput, type VenueSummary } from '@irl/shared';
import { Lightbulb, Link2, Lock, Plus, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useState, type FormEvent } from 'react';
import { haptic } from '@/components/motion/haptics';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { useCity, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Button, IconButton } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Form';
import { PageHeader } from '@/components/ui/PageHeader';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { socialApi } from '../lib/api';
import { useDraft, useIsClient } from '../lib/drafts';
import { fieldErrors, useApiErrorText } from '../lib/errors';
import { zonedToIso } from '../lib/time';
import { EntityPickerSheet, type Picked } from '../ui/EntitySearch';
import { ChoiceCards, ErrorSummary, FormSection } from '../ui/Form';
import { BackLink, RowsSkeleton } from '../ui/Layout';
import { TextArea } from '../ui/TextArea';

const MAX_OPTIONS = 8;

interface DraftOption {
  key: string;
  title: string;
  note: string;
  eventId: string | null;
  venueId: string | null;
  subtitle: string;
  cover: ImageRef | null;
  icon: string;
  color: string | null;
  venueType?: string;
}

interface Values {
  title: string;
  description: string;
  timeLabel: string;
  date: string;
  time: string;
  closesDate: string;
  closesTime: string;
  joinPolicy: 'link' | 'invited_only';
  maxMembers: string;
  options: DraftOption[];
}

export interface PlanPrefill {
  venue: VenueSummary | null;
  event: EventCard | null;
  date: string | null;
}

let counter = 0;
const nextKey = () => `${Date.now().toString(36)}-${(counter += 1)}`;

function venueOption(venue: VenueSummary): DraftOption {
  return { key: nextKey(), title: venue.name.slice(0, 100), note: '', eventId: null, venueId: venue.id, subtitle: venue.locality ?? '', cover: venue.cover, icon: 'map-pin', color: null, venueType: venue.venueType };
}

function eventOption(event: EventCard, locale: string): DraftOption {
  return {
    key: nextKey(),
    title: event.title.slice(0, 100),
    note: '',
    eventId: event.id,
    venueId: null,
    subtitle: [formatEventWhen(event.startsAt, event.timezone, locale === 'hi' ? 'hi' : 'en'), event.venue?.name ?? event.locationName].filter(Boolean).join(' · '),
    cover: event.cover,
    icon: event.category.icon,
    color: event.category.color,
  };
}

function toInput(v: Values, timezone: string, cityId: string): PlanInput {
  const startsAt = v.date && v.time ? zonedToIso(v.date, v.time, timezone) : null;
  const closes = v.closesDate && v.closesTime ? zonedToIso(v.closesDate, v.closesTime, timezone) : null;
  return {
    title: v.title.trim(),
    description: v.description.trim() || null,
    timeLabel: v.timeLabel.trim() || null,
    startsAt,
    cityId,
    joinPolicy: v.joinPolicy,
    maxMembers: Number(v.maxMembers),
    votingClosesAt: closes,
    options: v.options.map((o) => ({ title: o.title.trim(), note: o.note.trim() || null, eventId: o.eventId, venueId: o.venueId })),
  };
}

function useValidate(timezone: string) {
  const { t } = useI18n();
  return (v: Values) => {
    const e: Record<string, string> = {};
    const title = v.title.trim().length;
    if (title < 3 || title > 100) e.title = t('social.planForm.errorTitle');
    if (v.time && !v.date) e.startsAt = t('social.planForm.errorDateNeeded');
    const startsAt = v.date && v.time ? zonedToIso(v.date, v.time, timezone) : null;
    if (startsAt && Date.parse(startsAt) <= Date.now()) e.startsAt = t('social.planForm.errorPast');
    if (v.closesDate) {
      const closes = zonedToIso(v.closesDate, v.closesTime || '18:00', timezone);
      if (!closes || Date.parse(closes) <= Date.now() || (startsAt !== null && closes > startsAt)) e.votingClosesAt = t('social.planForm.errorCloses');
    }
    const max = Number(v.maxMembers);
    if (!Number.isInteger(max) || max < 2 || max > 100) e.maxMembers = t('social.planForm.errorMax');
    v.options.forEach((o, i) => {
      const length = o.title.trim().length;
      if (length < 2 || length > 100) e[`option-${i}`] = t('social.planForm.errorOption');
    });
    return e;
  };
}

function OptionRow({ option, index, error, onChange, onRemove }: { option: DraftOption; index: number; error?: string; onChange: (change: Partial<DraftOption>) => void; onRemove: () => void }) {
  const { t } = useI18n();
  const linked = option.eventId !== null || option.venueId !== null;
  return (
    <li data-field={`option-${index}`} className="reveal flex gap-3 rounded-card border border-line bg-surface p-3">
      {linked ? (
        <Img
          image={option.cover}
          sizes="56px"
          ratio={1}
          credit="tooltip"
          className="h-14 w-14 shrink-0 rounded-control"
          fallback={<PlaceArt seed={option.eventId ?? option.venueId ?? option.key} icon={option.icon} color={option.color} venueType={option.venueType} className="absolute inset-0" />}
        />
      ) : (
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-control bg-violet-soft text-violet">
          <Lightbulb size={22} />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Field label={t('social.planForm.optionName')} error={error}>
          <TextInput value={option.title} maxLength={100} onChange={(e) => onChange({ title: e.target.value })} />
        </Field>
        {option.subtitle ? <p className="truncate text-caption text-fg-2">{option.subtitle}</p> : null}
        <Field label={t('social.planForm.optionNote')}>
          <TextInput value={option.note} maxLength={300} onChange={(e) => onChange({ note: e.target.value })} />
        </Field>
      </div>
      <IconButton label={t('social.planForm.removeOption', { n: index + 1 })} onClick={onRemove}>
        <X size={18} aria-hidden="true" />
      </IconButton>
    </li>
  );
}

function Composer({ prefill }: { prefill: PlanPrefill }) {
  const { t, locale } = useI18n();
  const { user } = useSession();
  const { city } = useCity();
  const { meta } = useMeta();
  const router = useRouter();
  const toast = useToast();
  const errorText = useApiErrorText();
  const prefillCity = prefill.venue?.citySlug ?? prefill.event?.citySlug;
  const planCity = meta.cities.find((c) => c.slug === prefillCity) ?? city;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const validate = useValidate(planCity.timezone);

  const initial = useCallback((): Values => {
    const options: DraftOption[] = [];
    if (prefill.venue) options.push(venueOption(prefill.venue));
    if (prefill.event) options.push(eventOption(prefill.event, locale));
    return { title: '', description: '', timeLabel: '', date: prefill.date ?? '', time: prefill.date ? '19:00' : '', closesDate: '', closesTime: '', joinPolicy: 'link', maxMembers: '20', options };
  }, [prefill, locale]);
  const draft = useDraft(`plan-${user?.id ?? 'me'}-${prefill.venue?.id ?? prefill.event?.id ?? 'new'}-${prefill.date ?? ''}`, initial);
  const v = draft.value;
  const patch = draft.patch;
  const setOption = (key: string, change: Partial<DraftOption>) => patch({ options: v.options.map((o) => (o.key === key ? { ...o, ...change } : o)) });
  const addOption = (option: DraftOption) => {
    if (v.options.length >= MAX_OPTIONS) return;
    patch({ options: [...v.options, option] });
    haptic('light');
  };
  const onPick = (picked: Picked) => {
    addOption(picked.type === 'venue' ? venueOption(picked.venue) : eventOption(picked.event, locale));
    setPicking(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(v);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) {
      haptic('warning');
      return;
    }
    setBusy(true);
    try {
      const input = toInput({ ...v, closesTime: v.closesDate ? v.closesTime || '18:00' : '' }, planCity.timezone, planCity.id);
      const plan = await socialApi.createPlan(input, draft.keyFor(input));
      draft.clear();
      haptic('success');
      track('plan_created', { entityType: 'plan', entityId: plan.id });
      if (prefill.venue) track('plan_from_going', { entityType: 'venue', entityId: prefill.venue.id });
      toast({ tone: 'success', title: t('social.planForm.created') });
      router.push(`/plans/${plan.id}?invite=1`);
      router.refresh();
    } catch (e) {
      setErrors(fieldErrors(e));
      setServerError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <ErrorSummary errors={errors} serverError={serverError} />
      {prefill.venue ? <p className="rounded-card bg-accent-soft p-3 text-secondary font-extrabold">{t('social.planForm.fromGoing', { place: prefill.venue.name })}</p> : null}
      {draft.restored ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-violet-soft p-3">
          <p className="text-secondary font-bold">{t('social.event.draftRestored')}</p>
          <Button variant="ghost" size="sm" onClick={draft.reset}>
            {t('social.event.discard')}
          </Button>
        </div>
      ) : null}

      <FormSection title={t('social.planForm.options')} hint={t('social.planForm.optionsHint', { max: MAX_OPTIONS })}>
        <div data-field="options">
          {v.options.length > 0 ? (
            <ul className="mb-3 flex flex-col gap-3">
              {v.options.map((option, i) => (
                <OptionRow key={option.key} option={option} index={i} error={errors[`option-${i}`]} onChange={(change) => setOption(option.key, change)} onRemove={() => patch({ options: v.options.filter((o) => o.key !== option.key) })} />
              ))}
            </ul>
          ) : null}
          {v.options.length < MAX_OPTIONS ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" full onClick={() => setPicking(true)} leading={<Search size={18} aria-hidden="true" />}>
                {t('social.planForm.addSearch')}
              </Button>
              <Button variant="ghost" full onClick={() => addOption({ key: nextKey(), title: '', note: '', eventId: null, venueId: null, subtitle: '', cover: null, icon: 'sparkles', color: null })} leading={<Plus size={18} aria-hidden="true" />}>
                {t('social.planForm.addIdea')}
              </Button>
            </div>
          ) : null}
          {errors.options ? <p className="mt-2 text-caption font-bold text-danger">{errors.options}</p> : null}
        </div>
      </FormSection>

      <FormSection title={t('social.event.basics')}>
        <div data-field="title">
          <Field label={t('social.planForm.name')} required error={errors.title}>
            <TextInput value={v.title} maxLength={100} placeholder={t('social.planForm.namePlaceholder')} onChange={(e) => patch({ title: e.target.value })} />
          </Field>
        </div>
        <div data-field="description">
          <Field label={t('social.planForm.description')} optional={t('common.optional')} error={errors.description}>
            <TextArea rows={3} maxLength={1000} value={v.description} onChange={(e) => patch({ description: e.target.value })} />
          </Field>
        </div>
        <div data-field="timeLabel">
          <Field label={t('social.planForm.timeLabel')} optional={t('common.optional')} error={errors.timeLabel}>
            <TextInput value={v.timeLabel} maxLength={60} placeholder={t('social.planForm.timeLabelPlaceholder')} onChange={(e) => patch({ timeLabel: e.target.value })} />
          </Field>
        </div>
        <div data-field="startsAt" className="grid grid-cols-2 gap-3">
          <Field label={t('social.planForm.date')} optional={t('common.optional')} error={errors.startsAt}>
            <TextInput type="date" value={v.date} onChange={(e) => patch({ date: e.target.value, time: e.target.value && !v.time ? '19:00' : e.target.value ? v.time : '' })} />
          </Field>
          <Field label={t('social.planForm.time')} optional={t('common.optional')}>
            <TextInput type="time" value={v.time} onChange={(e) => patch({ time: e.target.value })} />
          </Field>
        </div>
        <div data-field="votingClosesAt" className="grid grid-cols-2 gap-3">
          <Field label={t('social.planForm.closes')} hint={t('social.planForm.closesHint')} error={errors.votingClosesAt}>
            <TextInput type="date" value={v.closesDate} max={v.date || undefined} onChange={(e) => patch({ closesDate: e.target.value, closesTime: e.target.value && !v.closesTime ? '18:00' : e.target.value ? v.closesTime : '' })} />
          </Field>
          <Field label={t('social.planForm.time')}>
            <TextInput type="time" value={v.closesTime} disabled={!v.closesDate} onChange={(e) => patch({ closesTime: e.target.value })} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t('social.planForm.joinPolicy')}>
        <ChoiceCards
          label={t('social.planForm.joinPolicy')}
          value={v.joinPolicy}
          onChange={(joinPolicy) => patch({ joinPolicy })}
          options={[
            { id: 'link', title: t('social.planForm.link'), hint: t('social.planForm.linkHint'), icon: Link2 },
            { id: 'invited_only', title: t('social.planForm.invitedOnly'), hint: t('social.planForm.invitedOnlyHint'), icon: Lock },
          ]}
        />
        <div data-field="maxMembers">
          <Field label={t('social.planForm.maxMembers')} error={errors.maxMembers} className="max-w-40">
            <TextInput type="number" inputMode="numeric" min={2} max={100} value={v.maxMembers} onChange={(e) => patch({ maxMembers: e.target.value })} />
          </Field>
        </div>
      </FormSection>

      <div className="sticky bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom)+8px)] z-10 sm:bottom-4">
        <Button type="submit" size="lg" full className="shadow-raised" loading={busy} loadingLabel={t('social.planForm.creating')}>
          {t('social.planForm.create')}
        </Button>
      </div>

      <EntityPickerSheet
        open={picking}
        onClose={() => setPicking(false)}
        title={t('social.planForm.addSearch')}
        citySlug={planCity.slug}
        exclude={v.options.flatMap((o) => [o.eventId, o.venueId].filter((id): id is string => id !== null))}
        onPick={onPick}
      />
    </form>
  );
}

/** `/create?type=plan` (optionally `&venue=&date=` from "Make it a plan", or `&event=`). */
export function PlanComposer({ prefill, backHref }: { prefill: PlanPrefill; backHref: string }) {
  const { t } = useI18n();
  const isClient = useIsClient();
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href={backHref}>{backHref === '/create' ? t('create.backToCreate') : t('create.backToPlace')}</BackLink>
      <PageHeader title={t('social.planForm.title')} subtitle={t('social.planForm.subtitle')} />
      {isClient ? <Composer prefill={prefill} /> : <RowsSkeleton rows={3} height="h-40" />}
    </div>
  );
}
