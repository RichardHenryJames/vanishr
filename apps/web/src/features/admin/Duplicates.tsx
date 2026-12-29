'use client';

import { formatEventWhen, type DuplicateGroup } from '@irl/shared';
import { CheckCircle2, GitMerge } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/features/social/ui/ConfirmDialog';
import { LoadMore, RowsSkeleton } from '@/features/social/ui/Layout';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { EVENT_STATUS } from './EventList';
import { CitySelect, FilterBar, useAdminAction, useAdminList } from './ui';

function Group({ group }: { group: DuplicateGroup }) {
  const { t, tn, locale } = useI18n();
  const { run } = useAdminAction();
  // Keep the published one with the most interest by default.
  const [keep, setKeep] = useState(() => {
    const ranked = [...group.events].sort((a, b) => Number(b.status === 'published') - Number(a.status === 'published') || b.goingCount + b.interestedCount - (a.goingCount + a.interestedCount));
    return ranked[0]?.id ?? '';
  });
  const [confirming, setConfirming] = useState(false);
  const kept = group.events.find((e) => e.id === keep);
  const others = group.events.filter((e) => e.id !== keep);

  const merge = () =>
    run(async () => {
      for (const event of others) await browserApi().admin.mergeEvent(event.id, keep);
    }, t('admin.duplicates.merged'));

  return (
    <section className="rounded-xl bg-raised p-4 shadow-card">
      <ul role="radiogroup" aria-label={t('admin.duplicates.keep')} className="flex flex-col gap-2">
        {group.events.map((event) => {
          const active = event.id === keep;
          return (
            <li key={event.id} className={cn('flex flex-wrap items-center gap-3 rounded-card border-2 p-3', active ? 'border-fg bg-accent-soft' : 'border-line')}>
              <button type="button" role="radio" aria-checked={active} onClick={() => setKeep(event.id)} className="press flex min-h-11 min-w-0 flex-1 items-start gap-3 text-start">
                <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-fg bg-accent text-on-accent' : 'border-line-strong')}>
                  {active ? <CheckCircle2 size={14} aria-hidden="true" /> : null}
                </span>
                <span className="min-w-0">
                  <span className="block font-extrabold">{event.title}</span>
                  <span className="block text-caption text-fg-2">
                    {[formatEventWhen(event.startsAt, event.timezone, locale), event.venue?.name ?? event.locationName, event.sourceName ?? event.createdBy?.displayName].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
              <Badge tone={EVENT_STATUS[event.status].tone}>{t(EVENT_STATUS[event.status].key)}</Badge>
              <LinkButton size="sm" variant="ghost" href={`/admin/events/${event.id}`}>
                {t('admin.common.edit')}
              </LinkButton>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex justify-end">
        <Button variant="secondary" disabled={!kept || others.length === 0} onClick={() => setConfirming(true)} leading={<GitMerge size={18} aria-hidden="true" />}>
          {t('admin.duplicates.merge')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={tn('admin.duplicates.mergeTitle', others.length, { title: kept?.title ?? '' })}
        body={t('admin.duplicates.mergeBody')}
        confirmLabel={t('admin.duplicates.merge')}
        danger
        onConfirm={merge}
      />
    </section>
  );
}

export function Duplicates() {
  const { t } = useI18n();
  const [city, setCity] = useState('');
  const list = useAdminList(['duplicates', city], (cursor) => browserApi().admin.duplicates({ city: city || undefined, cursor }));

  return (
    <>
      <FilterBar>
        <CitySelect value={city} onChange={setCity} />
        <p className="max-w-md flex-1 text-secondary text-fg-2">{t('admin.duplicates.intro')}</p>
      </FilterBar>
      {list.isPending ? (
        <RowsSkeleton rows={3} height="h-40" />
      ) : list.isError && list.items.length === 0 ? (
        <ErrorState compact onRetry={() => void list.refetch()} />
      ) : list.items.length === 0 ? (
        <EmptyState compact art="no-events" title={t('admin.duplicates.empty')} />
      ) : (
        <>
          <div className="stagger flex flex-col gap-3">
            {list.items.map((group) => (
              <Group key={`${group.key}-${group.events.map((e) => e.id).join()}`} group={group} />
            ))}
          </div>
          <LoadMore hasMore={list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
        </>
      )}
    </>
  );
}
