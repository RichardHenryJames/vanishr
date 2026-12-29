'use client';

import { ApiError, type ReportReason, type ReportTargetType } from '@irl/shared';
import { useState } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useApiErrorText } from '../lib/errors';
import { TextArea } from './TextArea';

const REASONS: ReportReason[] = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'scam', 'misleading', 'illegal', 'underage', 'duplicate', 'other'];

export interface ReportTarget {
  type: ReportTargetType;
  id: string;
}

function Form({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await browserApi().reports.create({ targetType: target.type, targetId: target.id, reason, details: details.trim() || null });
      toast({ tone: 'success', title: t('social.report.done') });
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'duplicate') {
        toast({ tone: 'info', title: t('social.report.already') });
        onClose();
        return;
      }
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('social.report.title', { what: t(`social.report.what.${target.type}`) })}
      description={t('social.report.body')}
      className="max-h-[90dvh] overflow-y-auto"
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" disabled={!reason} loading={busy} onClick={() => void submit()}>
            {t('social.report.submit')}
          </Button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2 text-meta font-extrabold">{t('social.report.reasonLabel')}</legend>
        <div className="flex flex-col">
          {REASONS.map((value) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-2 hover:bg-sunken">
              <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="h-5 w-5 accent-[var(--irl-accent-pressed)]" />
              <span className="text-body">{t(`social.report.reasons.${value}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-3 block text-meta font-extrabold">
        {t('social.report.details')}
        <TextArea className="mt-1 font-medium" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-secondary font-bold text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/** `report({ type, id })` opens the report form (sign-in first for visitors). Render `dialog` once. */
export function useReport() {
  const { t } = useT();
  const gate = useAuthGate();
  const [target, setTarget] = useState<ReportTarget | null>(null);
  return {
    report: (next: ReportTarget) => {
      if (gate.require(t('auth.reasonGeneric'))) setTarget(next);
    },
    dialog: target ? <Form target={target} onClose={() => setTarget(null)} /> : null,
  };
}
