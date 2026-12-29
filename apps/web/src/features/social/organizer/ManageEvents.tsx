'use client';

import { formatEventWhen, type EventStatus, type OrganizerDetail, type OrganizerEvent } from '@irl/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, MessageSquareWarning, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Field, Select } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { routes } from '@/lib/routes';
import { usePaged } from '../lib/paged';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LoadMore, RowsSkeleton } from '../ui/Layout';
import { TextArea } from '../ui/TextArea';

const STATUS = {
  draft: { key: 'social.organizer.statusDraft', tone: 'neutral' },
  pending_review: { key: 'social.organizer.statusPending', tone: 'violet' },
  published: { key: 'social.organizer.statusPublished', tone: 'success' },
  cancelled: { key: 'social.organizer.statusCancelled', tone: 'danger' },
  rejected: { key: 'social.organizer.statusRejected', tone: 'danger' },
  removed: { key: 'social.organizer.statusRemoved', tone: 'danger' },
  completed: { key: 'social.organizer.statusCompleted', tone: 'neutral' },
} as const satisfies Record<EventStatus, { key: string; tone: BadgeTone }>;

const EDITABLE: EventStatus[] = ['draft', 'pending_review', 'published', 'rejected'];

export function ManageEvents({ organizer, onChanged }: { organizer: OrganizerDetail; onChanged: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const [status, setStatus] = useState<EventStatus | ''>('');
  const [doomed, setDoomed] = useState<OrganizerEvent | null>(null);
  const [reason, setReason] = useState('');
  const [now] = useState(() => Date.now());
  const events = usePaged<OrganizerEvent>({
    queryKey: ['organizer-events', organizer.id, status],
    fetch: (cursor) => browserApi().organizers.events(organizer.id, { status: status || undefined, cursor }),
  });

  const cancel = async () => {
    if (!doomed) return;
    await browserApi().events.cancel(doomed.id, reason.trim());
    toast({ tone: 'success', title: t('social.organizer.cancelled') });
    setReason('');
    await client.invalidateQueries({ queryKey: ['organizer-events', organizer.id] });
    await client.invalidateQueries({ queryKey: ['organizer-analytics', organizer.id] });
    onChanged();
  };

  const create = (
    <LinkButton href={`/create?type=event&organizer=${organizer.id}`} leading={<Plus size={18} aria-hidden="true" />}>
      {t('social.organizer.newEvent')}
    </LinkButton>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {create}
        <Select aria-label={t('social.organizer.statusFilter')} value={status} onChange={(e) => setStatus(e.target.value as EventStatus | '')} className="w-auto">
          <option value="">{t('social.organizer.allStatuses')}</option>
          {(Object.keys(STATUS) as EventStatus[]).map((s) => (
            <option key={s} value={s}>
              {t(STATUS[s].key)}
            </option>
          ))}
        </Select>
      </div>
      {events.isPending ? (
        <RowsSkeleton height="h-24" />
      ) : events.isError && events.items.length === 0 ? (
        <ErrorState compact onRetry={() => void events.refetch()} />
      ) : events.items.length === 0 ? (
        <EmptyState compact art="no-events" title={t('social.organizer.noEvents')} body={t('social.organizer.noEventsBody')} />
      ) : (
        <ul className="stagger flex flex-col gap-2">
          {events.items.map((event) => {
            const look = STATUS[event.status];
            const upcoming = event.startsAt !== null && Date.parse(event.startsAt) > now;
            const cancellable = (event.status === 'published' || event.status === 'pending_review') && upcoming;
            const href = event.status === 'removed' || event.status === 'draft' ? null : routes.event(event.citySlug, event.slug);
            return (
              <li key={event.id} className="rounded-card bg-raised p-4 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-body font-extrabold">{event.title}</p>
                    <p className="text-caption text-fg-2">
                      {formatEventWhen(event.startsAt, event.timezone, locale)} · {t('social.organizer.going')}: {event.goingCount} · {t('social.organizer.interested')}: {event.interestedCount}
                    </p>
                  </div>
                  <Badge tone={look.tone}>{t(look.key)}</Badge>
                </div>
                {event.status === 'rejected' && event.rejectionReason ? (
                  <p className="mt-2 flex gap-2 rounded-card bg-danger-soft p-3 text-secondary">
                    <MessageSquareWarning size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
                    <span className="break-words">{t('social.organizer.rejectionReason', { reason: event.rejectionReason })}</span>
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {href ? (
                    <LinkButton href={href} variant="secondary" size="sm" leading={<Eye size={14} aria-hidden="true" />}>
                      {t('social.event.view')}
                    </LinkButton>
                  ) : null}
                  {EDITABLE.includes(event.status) ? (
                    <LinkButton href={`/create?type=event&edit=${event.id}`} variant="secondary" size="sm" leading={<Pencil size={14} aria-hidden="true" />}>
                      {t('social.organizer.edit')}
                    </LinkButton>
                  ) : null}
                  {cancellable ? (
                    <Button variant="ghost" size="sm" onClick={() => setDoomed(event)} leading={<Ban size={14} aria-hidden="true" />}>
                      {t('social.organizer.cancelEvent')}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <LoadMore hasMore={events.hasNextPage} loading={events.isFetchingNextPage} onMore={() => void events.fetchNextPage()} />
      <ConfirmDialog
        open={doomed !== null}
        onClose={() => setDoomed(null)}
        title={t('social.organizer.cancelTitle', { title: doomed?.title ?? '' })}
        body={t('social.organizer.cancelBody')}
        confirmLabel={t('social.organizer.cancelEvent')}
        danger
        disabled={reason.trim().length < 3}
        onConfirm={cancel}
      >
        <Field label={t('social.organizer.cancelReason')} required>
          <TextArea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
