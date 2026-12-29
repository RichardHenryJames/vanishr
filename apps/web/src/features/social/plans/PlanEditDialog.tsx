'use client';

import type { PlanDetail, PlanInput } from '@irl/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { fieldErrors, useApiErrorText } from '../lib/errors';
import { isoToZoned, zonedToIso } from '../lib/time';
import { ChoiceCards } from '../ui/Form';
import { TextArea } from '../ui/TextArea';

/** The host edits the plan while it is still voting. Only changed fields are sent. */
export function PlanEditDialog({ plan, timezone, onClose, onSaved }: { plan: PlanDetail; timezone: string; onClose: () => void; onSaved: (plan: PlanDetail) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useApiErrorText();
  const start = isoToZoned(plan.startsAt, timezone);
  const closes = isoToZoned(plan.votingClosesAt, timezone);
  const [form, setForm] = useState({
    title: plan.title,
    description: plan.description ?? '',
    timeLabel: plan.timeLabel ?? '',
    date: start.date,
    time: start.time,
    closeDate: closes.date,
    closeTime: closes.time,
    joinPolicy: plan.joinPolicy,
    maxMembers: String(plan.maxMembers),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));

  const save = async () => {
    const found: Record<string, string> = {};
    const startsAt = form.date ? zonedToIso(form.date, form.time || '19:00', timezone) : null;
    const votingClosesAt = form.closeDate ? zonedToIso(form.closeDate, form.closeTime || '23:59', timezone) : null;
    const max = Number(form.maxMembers);
    if (form.title.trim().length < 3) found.title = t('social.planForm.errorTitle');
    if (startsAt && startsAt !== plan.startsAt && Date.parse(startsAt) < Date.now()) found.startsAt = t('social.planForm.errorPast');
    if (votingClosesAt && votingClosesAt !== plan.votingClosesAt && (Date.parse(votingClosesAt) < Date.now() || (startsAt && votingClosesAt > startsAt))) found.votingClosesAt = t('social.planForm.errorCloses');
    if (!Number.isInteger(max) || max < 2 || max > 100 || max < plan.memberCount) found.maxMembers = t('social.planForm.errorMax');
    if (form.time && !form.date) found.startsAt = t('social.planForm.errorDateNeeded');
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const change: Partial<PlanInput> = {};
    if (form.title.trim() !== plan.title) change.title = form.title.trim();
    if ((form.description.trim() || null) !== plan.description) change.description = form.description.trim() || null;
    if ((form.timeLabel.trim() || null) !== plan.timeLabel) change.timeLabel = form.timeLabel.trim() || null;
    if (startsAt !== plan.startsAt) change.startsAt = startsAt;
    if (votingClosesAt !== plan.votingClosesAt) change.votingClosesAt = votingClosesAt;
    if (form.joinPolicy !== plan.joinPolicy) change.joinPolicy = form.joinPolicy;
    if (max !== plan.maxMembers) change.maxMembers = max;
    if (Object.keys(change).length === 0) return onClose();
    setBusy(true);
    try {
      onSaved(await browserApi().plans.update(plan.id, change));
      toast({ tone: 'success', title: t('social.common.changesSaved') });
      onClose();
    } catch (e) {
      setErrors({ ...fieldErrors(e), form: errorText(e) });
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('social.plans.editTitle')}
      className="max-h-[90dvh] overflow-y-auto"
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            {t('social.common.saveChanges')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('social.planForm.name')} error={errors.title}>
          <TextInput value={form.title} maxLength={100} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label={t('social.planForm.description')} error={errors.description}>
          <TextArea rows={3} maxLength={1000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label={t('social.planForm.timeLabel')} error={errors.timeLabel}>
          <TextInput value={form.timeLabel} maxLength={60} placeholder={t('social.planForm.timeLabelPlaceholder')} onChange={(e) => set({ timeLabel: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('social.planForm.date')} error={errors.startsAt}>
            <TextInput type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label={t('social.planForm.time')}>
            <TextInput type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-meta font-extrabold">{t('social.planForm.closes')}</legend>
          <div className="grid grid-cols-2 gap-3">
            <TextInput type="date" aria-label={t('social.planForm.date')} value={form.closeDate} onChange={(e) => set({ closeDate: e.target.value })} />
            <TextInput type="time" aria-label={t('social.planForm.time')} value={form.closeTime} onChange={(e) => set({ closeTime: e.target.value })} />
          </div>
          {errors.votingClosesAt ? (
            <p role="alert" className="mt-1 text-caption font-bold text-danger">
              {errors.votingClosesAt}
            </p>
          ) : null}
        </fieldset>
        <ChoiceCards
          label={t('social.planForm.joinPolicy')}
          value={form.joinPolicy}
          onChange={(joinPolicy) => set({ joinPolicy })}
          options={[
            { id: 'link', title: t('social.planForm.link'), hint: t('social.planForm.linkHint') },
            { id: 'invited_only', title: t('social.planForm.invitedOnly'), hint: t('social.planForm.invitedOnlyHint') },
          ]}
        />
        <Field label={t('social.planForm.maxMembers')} error={errors.maxMembers}>
          <TextInput type="number" inputMode="numeric" min={2} max={100} value={form.maxMembers} onChange={(e) => set({ maxMembers: e.target.value })} />
        </Field>
        {errors.form ? (
          <p role="alert" className="text-secondary font-bold text-danger">
            {errors.form}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
