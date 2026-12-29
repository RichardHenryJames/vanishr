'use client';

import { eventPath, formatEventWhen, type EventStatus, type OrganizerDetail, type OrganizerEventStats } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, Pencil, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useCity, useMeta } from '@/components/providers/MetaProvider';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useApiErrorText } from '../lib/errors';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RowsSkeleton } from '../ui/Layout';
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
  const { city } = useCity();
  const { meta } = useMeta();
  const router = useRouter();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [opening, setOpening] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<OrganizerEventStats | null>(null);
  const [reason, setReason] = useState('');
  const [now] = useState(() => Date.now());
  const timezone = meta.cities.find((c) => c.slug === organizer.city?.slug)?.timezone ?? city.timezone;
  const stats = useQuery({ queryKey: ['organizer-analytics', organizer.id, 365], queryFn: () => browserApi().organizers.analytics(organizer.id, 365) });
  const events = [...(stats.data?.events ?? [])].sort((a, b) => (b.startsAt ?? '').localeCompare(a.startsAt ?? ''));

  // Analytics rows carry no slug, so the page address is looked up when asked for.
  const view = async (id: string) => {
    setOpening(id);
    try {
      const event = await browserApi().events.get(id);
      router.push(eventPath(event.citySlug, event.slug));
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
      setOpening(null);
    }
  };

  const cancel = async () => {
    if (!doomed) return;
    await browserApi().events.cancel(doomed.eventId, reason.trim());
    toast({ tone: 'success', title: t('social.organizer.cancelled') });
    setReason('');
    await client.invalidateQueries({ queryKey: ['organizer-analytics', organizer.id] });
    onChanged();
  };

  const create = (
    <LinkButton href={`/create?type=event&organizer=${organizer.id}`} leading={<Plus size={18} aria-hidden="true" />}>
      {t('social.organizer.newEvent')}
    </LinkButton>
  );

  if (stats.isPending) return <RowsSkeleton height="h-24" />;
  if (stats.isError) return <ErrorState compact onRetry={() => void stats.refetch()} />;
  if (events.length === 0) return <EmptyState compact art="no-events" title={t('social.organizer.noEvents')} body={t('social.organizer.noEventsBody')} action={create} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="self-start">{create}</div>
      <ul className="stagger flex flex-col gap-2">
        {events.map((event) => {
          const status = STATUS[event.status];
          const upcoming = event.startsAt !== null && Date.parse(event.startsAt) > now;
          const cancellable = (event.status === 'published' || event.status === 'pending_review') && upcoming;
          return (
            <li key={event.eventId} className="rounded-card bg-raised p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-body font-extrabold">{event.title}</p>
                  <p className="text-caption text-fg-2">
                    {formatEventWhen(event.startsAt, timezone, locale)} · {t('social.organizer.going')}: {event.going} · {t('social.organizer.views')}: {event.views}
                  </p>
                </div>
                <Badge tone={status.tone}>{t(status.key)}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" loading={opening === event.eventId} onClick={() => void view(event.eventId)} leading={<Eye size={14} aria-hidden="true" />}>
                  {t('social.event.view')}
                </Button>
                {EDITABLE.includes(event.status) ? (
                  <LinkButton href={`/create?type=event&edit=${event.eventId}`} variant="secondary" size="sm" leading={<Pencil size={14} aria-hidden="true" />}>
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
