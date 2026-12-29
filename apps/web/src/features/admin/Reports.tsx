'use client';

import { ApiError, type AdminReport, type ReportTargetType } from '@irl/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Flag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog, InvalidFields } from '@/features/social/ui/ConfirmDialog';
import { ChoiceCards } from '@/features/social/ui/Form';
import { LoadMore, RowsSkeleton } from '@/features/social/ui/Layout';
import { TextArea } from '@/features/social/ui/TextArea';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { AdminHeader, FilterBar, FilterSelect, useAdminAction, useAdminList, useDateText } from './ui';

const TYPES = {
  user: 'admin.reports.typeUser',
  event: 'admin.reports.typeEvent',
  venue: 'admin.reports.typeVenue',
  venue_photo: 'admin.reports.typeVenuePhoto',
  community: 'admin.reports.typeCommunity',
  community_post: 'admin.reports.typePost',
  comment: 'admin.reports.typeComment',
  message: 'admin.reports.typeMessage',
  plan: 'admin.reports.typePlan',
  organizer: 'admin.reports.typeOrganizer',
} as const satisfies Record<ReportTargetType, string>;

const STATUS = { open: 'admin.reports.statusOpen', reviewing: 'admin.reports.statusReviewing', actioned: 'admin.reports.statusActioned', dismissed: 'admin.reports.statusDismissed' } as const;

type Action = 'dismiss' | 'hide' | 'remove' | 'warn' | 'suspend';
const ACTIONS = {
  dismiss: { title: 'admin.reports.dismiss', hint: 'admin.reports.dismissHint' },
  hide: { title: 'admin.reports.hideAction', hint: 'admin.reports.hideHint' },
  remove: { title: 'admin.reports.removeAction', hint: 'admin.reports.removeHint' },
  warn: { title: 'admin.reports.warn', hint: 'admin.reports.warnHint' },
  suspend: { title: 'admin.reports.suspend', hint: 'admin.reports.suspendHint' },
} as const satisfies Record<Action, { title: string; hint: string }>;

function ResolveDialog({ report, onClose }: { report: AdminReport; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const { run } = useAdminAction();
  const [action, setAction] = useState<Action>('dismiss');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const actions: Action[] = report.targetType === 'user' ? ['dismiss', 'warn', 'suspend'] : ['dismiss', 'hide', 'remove', 'warn', 'suspend'];

  const resolve = async () => {
    const text = note.trim();
    if (action === 'warn' && text.length < 3) {
      setError(t('admin.common.reasonHint'));
      throw new InvalidFields();
    }
    try {
      await run(() => browserApi().admin.resolveReport(report.id, action, text || undefined), t('admin.reports.resolved'));
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e;
      toast({ tone: 'info', title: t('admin.reports.handled') });
      await client.invalidateQueries({ queryKey: ['admin'] });
    }
  };

  return (
    <ConfirmDialog open onClose={onClose} title={t('admin.reports.resolveTitle')} confirmLabel={t('admin.reports.resolve')} danger={action === 'remove' || action === 'suspend'} onConfirm={resolve}>
      <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto pe-1">
        <p className="text-secondary font-bold">{report.targetPreview?.title ?? t('admin.reports.unavailable')}</p>
        <ChoiceCards label={t('admin.reports.action')} value={action} onChange={setAction} options={actions.map((a) => ({ id: a, title: t(ACTIONS[a].title), hint: t(ACTIONS[a].hint) }))} />
        <Field label={action === 'warn' ? t('admin.reports.warnNote') : t('admin.reports.internalNote')} required={action === 'warn'} error={error}>
          <TextArea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </ConfirmDialog>
  );
}

function ReportCard({ report, onResolve }: { report: AdminReport; onResolve: () => void }) {
  const { t, tn } = useI18n();
  const { dateTime } = useDateText();
  const open = report.status === 'open' || report.status === 'reviewing';
  const path = report.targetPreview?.path;
  return (
    <article className="rounded-xl bg-raised p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="violet">{t(TYPES[report.targetType])}</Badge>
        <Badge tone="danger" icon={<Flag size={12} aria-hidden="true" />}>
          {t(`social.report.reasons.${report.reason}`)}
        </Badge>
        {report.openReportsOnTarget > 1 ? <Badge tone="accent">{tn('admin.reports.onTarget', report.openReportsOnTarget)}</Badge> : null}
        <span className="ms-auto text-caption text-fg-3">{dateTime(report.createdAt)}</span>
      </div>
      <p className="mt-2 break-words text-body font-extrabold">{report.targetPreview?.title ?? t('admin.reports.unavailable')}</p>
      {report.details ? <p className="mt-1 whitespace-pre-wrap break-words rounded-card bg-sunken p-3 text-secondary">{report.details}</p> : null}
      <p className="mt-2 text-caption text-fg-2">{t('admin.reports.reportedBy', { name: `${report.reporter.displayName} (@${report.reporter.username})` })}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {open ? (
          <Button size="sm" onClick={onResolve}>
            {t('admin.reports.resolve')}
          </Button>
        ) : (
          <Badge tone={report.status === 'actioned' ? 'success' : 'neutral'}>{t(STATUS[report.status])}</Badge>
        )}
        {path && path.startsWith('/') && !path.startsWith('//') ? (
          <Link href={path} className="press inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 text-meta font-extrabold hover:bg-sunken">
            <ExternalLink size={14} aria-hidden="true" />
            {t('admin.reports.open')}
          </Link>
        ) : null}
      </div>
    </article>
  );
}

export function Reports() {
  const { t } = useI18n();
  const [status, setStatus] = useState<keyof typeof STATUS>('open');
  const [type, setType] = useState('');
  const [resolving, setResolving] = useState<AdminReport | null>(null);
  const list = useAdminList(['reports', status, type], (cursor) => browserApi().admin.reports({ status, targetType: type || undefined, cursor }));

  return (
    <>
      <AdminHeader title={t('admin.reports.title')} />
      <FilterBar>
        <FilterSelect label={t('admin.common.status')} value={status} onChange={(v) => setStatus(v as keyof typeof STATUS)} options={(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((s) => ({ value: s, label: t(STATUS[s]) }))} />
        <FilterSelect label={t('admin.reports.targetType')} value={type} onChange={setType} options={[{ value: '', label: t('admin.common.all') }, ...(Object.keys(TYPES) as ReportTargetType[]).map((k) => ({ value: k, label: t(TYPES[k]) }))]} />
      </FilterBar>
      {list.isPending ? (
        <RowsSkeleton rows={4} height="h-32" />
      ) : list.isError && list.items.length === 0 ? (
        <ErrorState compact onRetry={() => void list.refetch()} />
      ) : list.items.length === 0 ? (
        <EmptyState compact art="no-activity" title={status === 'open' ? t('admin.reports.emptyOpen') : t('admin.common.emptyTitle')} body={status === 'open' ? t('admin.reports.emptyOpenBody') : t('admin.common.emptyBody')} />
      ) : (
        <>
          <ul className="stagger mx-auto flex max-w-3xl flex-col gap-3">
            {list.items.map((report) => (
              <li key={report.id}>
                <ReportCard report={report} onResolve={() => setResolving(report)} />
              </li>
            ))}
          </ul>
          <LoadMore hasMore={list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
        </>
      )}
      {resolving ? <ResolveDialog key={resolving.id} report={resolving} onClose={() => setResolving(null)} /> : null}
    </>
  );
}
