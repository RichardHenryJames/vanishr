'use client';

import { ApiError, newIdempotencyKey, type ReportReason, type ReportTargetType } from '@irl/shared';
import { Flag, ShieldAlert } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useId, useState, type FormEvent } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { haptic } from '@/components/motion/haptics';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';

const Sheet = dynamic(() => import('@/components/motion/Sheet').then((m) => m.Sheet), { ssr: false });

const REASONS: Record<'event' | 'venue' | 'venue_photo' | 'comment', ReportReason[]> = {
  event: ['misleading', 'scam', 'spam', 'duplicate', 'harassment', 'hate', 'sexual', 'violence', 'illegal', 'underage', 'other'],
  venue: ['misleading', 'duplicate', 'spam', 'illegal', 'sexual', 'violence', 'other'],
  venue_photo: ['misleading', 'sexual', 'violence', 'harassment', 'hate', 'underage', 'illegal', 'spam', 'other'],
  comment: ['harassment', 'hate', 'spam', 'sexual', 'violence', 'scam', 'underage', 'illegal', 'other'],
};

interface ReportButtonProps {
  targetType: Extract<ReportTargetType, 'event' | 'venue' | 'venue_photo' | 'comment'>;
  targetId: string;
  /** What is being reported, shown at the top of the sheet. */
  name: string;
  label: string;
  className?: string;
  /** A small icon-only trigger, for rows. */
  compact?: boolean;
}

/** "Report" with a reason and optional details. Signed-out visitors are asked to sign in first. */
export function ReportButton({ targetType, targetId, name, label, className, compact }: ReportButtonProps) {
  const { t } = useI18n();
  const gate = useAuthGate();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);

  const start = () => {
    if (!gate.require(t('discovery.report.signIn'))) return;
    setOpened(true);
    setOpen(true);
  };

  return (
    <>
      {compact ? (
        <button type="button" onClick={start} aria-label={label} title={label} aria-haspopup="dialog" className={cn('flex h-11 w-11 items-center justify-center rounded-full text-fg-3 hover:bg-sunken hover:text-fg', className)}>
          <Flag size={16} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" onClick={start} aria-haspopup="dialog" className={cn('press inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-meta font-bold text-fg-2 hover:bg-sunken hover:text-fg', className)}>
          <Flag size={16} aria-hidden="true" />
          {label}
        </button>
      )}
      {opened ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={t('discovery.report.title')} snapPoints={[0.85]}>
          <ReportForm targetType={targetType} targetId={targetId} name={name} onDone={() => setOpen(false)} />
        </Sheet>
      ) : null}
    </>
  );
}

function ReportForm({ targetType, targetId, name, onDone }: Pick<ReportButtonProps, 'targetType' | 'targetId' | 'name'> & { onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const id = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => newIdempotencyKey());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason) return;
    setBusy(true);
    try {
      await browserApi().request<void>('POST', '/v1/reports', { body: { targetType, targetId, reason, details: details.trim() || null }, idempotencyKey: key });
      haptic('success');
      toast({ tone: 'success', title: t('discovery.report.thanks') });
      onDone();
    } catch (error) {
      haptic('warning');
      const status = error instanceof ApiError ? error.status : 0;
      toast({ tone: status === 409 ? 'info' : 'error', title: t(status === 409 ? 'discovery.report.already' : status === 429 ? 'discovery.report.limit' : 'discovery.report.failed') });
      if (status === 409) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 pb-2">
      <p className="truncate text-secondary text-fg-2">{t('discovery.report.about', { name })}</p>
      <fieldset>
        <legend className="mb-2 text-meta font-extrabold">{t('discovery.report.why')}</legend>
        <div className="flex flex-col gap-1">
          {REASONS[targetType].map((value) => (
            <label key={value} className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-control px-3 transition-colors', reason === value ? 'bg-accent-soft' : 'hover:bg-sunken')}>
              <input type="radio" name={`${id}-reason`} value={value} checked={reason === value} onChange={() => setReason(value)} className="h-5 w-5 accent-[var(--color-fg)]" />
              <span className="text-body font-semibold">{t(`discovery.report.reasons.${value}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="text-meta font-extrabold">{t('discovery.report.details')}</span>
        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, 1000))}
          rows={3}
          className="w-full rounded-control border border-line-strong bg-raised px-4 py-3 text-body focus-visible:border-fg"
        />
      </label>
      <p className="flex items-start gap-2 text-caption text-fg-2">
        <ShieldAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        {t('discovery.report.urgent')}
      </p>
      <Button type="submit" size="lg" full disabled={!reason} loading={busy} loadingLabel={t('discovery.report.sending')}>
        {t('discovery.report.submit')}
      </Button>
    </form>
  );
}
