'use client';

import type { AttendanceStatus, UserSummary } from '@irl/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { UserRow } from '@/components/cards/SocialCards';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';

const FIRST_PAGE = 8;

interface AttendeesProps {
  eventId: string;
  goingCount: number;
  interestedCount: number;
  friends: UserSummary[];
}

/** Who is going or interested: people you follow first (lime ring), private people counted but never listed. */
export function Attendees({ eventId, goingCount, interestedCount, friends }: AttendeesProps) {
  const { t, tn } = useI18n();
  const [tab, setTab] = useState<AttendanceStatus>('going');
  const total = tab === 'going' ? goingCount : interestedCount;

  const query = useInfiniteQuery({
    queryKey: ['attendees', eventId, tab],
    queryFn: ({ pageParam }) => browserApi().events.attendees(eventId, tab, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
  });

  const people = query.data?.pages.flatMap((p) => p.items) ?? [];
  const friendIds = new Set(friends.map((f) => f.id));
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? people : people.slice(0, FIRST_PAGE);
  const hidden = query.data && !query.hasNextPage ? Math.max(0, total - people.length) : 0;
  const more = !showAll && people.length > FIRST_PAGE;

  return (
    <section aria-labelledby="event-people">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="event-people" className="text-section">
          {t('discovery.event.whoIsGoing')}
        </h2>
        <Segmented
          label={t('discovery.event.whoIsGoing')}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setShowAll(false);
          }}
          items={[
            { id: 'going', label: `${t('discovery.event.tabGoing')} · ${goingCount}` },
            { id: 'interested', label: `${t('discovery.event.tabInterested')} · ${interestedCount}` },
          ]}
        />
      </div>

      <div key={tab} className="fade-in rounded-card bg-raised px-4 py-2 shadow-card" aria-live="polite">
        {query.isPending ? (
          <div className="flex flex-col gap-3 py-2" aria-busy="true">
            <span className="sr-only">{t('a11y.loadingContent')}</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="skeleton h-10 w-10 !rounded-full" />
                <div className="skeleton h-4 w-40" />
              </div>
            ))}
          </div>
        ) : query.isError && people.length === 0 ? (
          <ErrorState compact onRetry={() => void query.refetch()} />
        ) : total === 0 && people.length === 0 ? (
          <p className="py-4 text-center text-secondary text-fg-2">{t(tab === 'going' ? 'discovery.event.noGoing' : 'discovery.event.noInterested')}</p>
        ) : (
          <>
            <ul className="stagger divide-y divide-line">
              {shown.map((user) => (
                <li key={user.id} title={friendIds.has(user.id) ? t('going.friendRing') : undefined}>
                  <UserRow user={user} ring={friendIds.has(user.id) ? 'friend' : undefined} />
                </li>
              ))}
            </ul>
            {hidden > 0 ? (
              <p className="flex items-center gap-2 py-3 text-caption font-semibold text-fg-2">
                <Lock size={14} aria-hidden="true" />
                {tn('discovery.event.hiddenPeople', hidden)}
              </p>
            ) : null}
          </>
        )}
        {more || query.hasNextPage ? (
          <div className="flex justify-center py-2">
            <Button
              variant="ghost"
              size="sm"
              loading={query.isFetchingNextPage}
              loadingLabel={t('common.loading')}
              onClick={() => {
                if (more) setShowAll(true);
                else void query.fetchNextPage();
              }}
            >
              {t('discovery.event.showMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
