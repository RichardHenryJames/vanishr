'use client';

import type { AppNotification, NotificationType, Page, TargetRef } from '@irl/shared';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Bell, CalendarClock, CheckCheck, MapPinCheck, MessageCircle, ShieldAlert, Store, UserPlus, Users, Vote, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useCity } from '@/components/providers/MetaProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Segmented } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/dates';
import { routes } from '@/lib/routes';

const ICONS: Record<NotificationType, LucideIcon> = {
  follow: UserPlus,
  follow_request: UserPlus,
  invitation: Users,
  plan_update: Vote,
  plan_vote: Vote,
  plan_finalized: Vote,
  plan_cancelled: Vote,
  event_reminder: CalendarClock,
  event_changed: CalendarClock,
  event_cancelled: CalendarClock,
  event_approved: CalendarClock,
  event_rejected: CalendarClock,
  community_update: Users,
  community_join_request: Users,
  organizer_announcement: Store,
  organizer_verified: Store,
  organizer_rejected: Store,
  message: MessageCircle,
  moderation: ShieldAlert,
  system: Bell,
  going_friend: MapPinCheck,
  going_match: MapPinCheck,
};

/** Only pages that exist get a link; others stay readable, non-link rows. */
export function notificationHref(target: TargetRef): string | null {
  const { kind, citySlug, slug, username } = target;
  if (kind === 'user') return username ? routes.user(username) : null;
  if (kind === 'organizer') return slug ? routes.organizer(slug) : null;
  if (!citySlug || !slug) return null;
  if (kind === 'event') return routes.event(citySlug, slug);
  if (kind === 'venue') return routes.venue(citySlug, slug);
  if (kind === 'community') return routes.community(citySlug, slug);
  return null;
}

function Row({ item, onRead }: { item: AppNotification; onRead: (id: string) => void }) {
  const { locale, t } = useI18n();
  const { city } = useCity();
  const Icon = ICONS[item.type] ?? Bell;
  const href = notificationHref(item.target);
  const unread = item.readAt === null;
  const body = (
    <>
      <span className="relative shrink-0">
        {item.actor ? (
          <Avatar user={item.actor} size={48} />
        ) : (
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sunken">
            <Icon size={20} aria-hidden="true" />
          </span>
        )}
        {item.actor ? (
          <span className="absolute -bottom-1 -end-1 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-on-accent ring-2 ring-raised">
            <Icon size={12} aria-hidden="true" />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-body leading-snug', unread ? 'font-extrabold' : 'font-semibold')}>{item.title}</span>
        {item.body ? <span className="mt-0.5 line-clamp-2 block text-secondary text-fg-2">{item.body}</span> : null}
        <time dateTime={item.createdAt} suppressHydrationWarning className="mt-0.5 block text-caption text-fg-3">
          {timeAgo(item.createdAt, locale, city.timezone)}
        </time>
      </span>
      {unread ? <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-violet" role="img" aria-label={t('activity.unread')} /> : null}
    </>
  );
  const classes = 'flex w-full items-start gap-3 rounded-card p-3 text-start transition-colors';
  const tone = unread ? 'bg-raised shadow-card' : 'hover:bg-sunken';
  if (href) {
    return (
      <Link href={href} onClick={() => unread && onRead(item.id)} className={cn(classes, tone, 'press')}>
        {body}
      </Link>
    );
  }
  return unread ? (
    <button type="button" onClick={() => onRead(item.id)} className={cn(classes, tone, 'press')}>
      {body}
    </button>
  ) : (
    <div className={cn(classes, 'bg-transparent')}>{body}</div>
  );
}

type Cache = InfiniteData<Page<AppNotification>, string | undefined>;

const markIn = (data: Cache | undefined, ids: string[] | 'all'): Cache | undefined =>
  data && {
    ...data,
    pages: data.pages.map((page) => ({ ...page, items: page.items.map((n) => (n.readAt === null && (ids === 'all' || ids.includes(n.id)) ? { ...n, readAt: new Date().toISOString() } : n)) })),
  };

/** The activity feed: unread stand out, marking read is instant and rolls back if the server refuses. */
export function ActivityView({ initial }: { initial: Page<AppNotification> }) {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const query = useInfiniteQuery({
    queryKey: ['notifications', 'list', filter],
    queryFn: ({ pageParam }) => browserApi().notifications.list({ unread: filter === 'unread' || undefined, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: filter === 'all' ? { pages: [initial], pageParams: [undefined] } : undefined,
    staleTime: 30_000,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const anyUnread = items.some((n) => n.readAt === null);

  const mark = async (ids: string[] | 'all') => {
    const snapshot = client.getQueriesData<Cache>({ queryKey: ['notifications', 'list'] });
    const count = client.getQueryData<{ count: number }>(['notifications', 'unread-count']);
    client.setQueriesData<Cache>({ queryKey: ['notifications', 'list'] }, (data) => markIn(data, ids));
    if (count) client.setQueryData(['notifications', 'unread-count'], { count: ids === 'all' ? 0 : Math.max(0, count.count - ids.length) });
    try {
      await browserApi().notifications.markRead(ids === 'all' ? { all: true } : { ids });
    } catch {
      for (const [key, data] of snapshot) client.setQueryData(key, data);
      if (count) client.setQueryData(['notifications', 'unread-count'], count);
      toast({ tone: 'error', title: t('activity.markError'), action: { label: t('common.retry'), onClick: () => void mark(ids) } });
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={t('activity.title')}
        actions={
          anyUnread ? (
            <Button variant="ghost" size="sm" onClick={() => void mark('all')} leading={<CheckCheck size={16} aria-hidden="true" />}>
              {t('activity.markAllRead')}
            </Button>
          ) : undefined
        }
      />
      <Segmented
        label={t('activity.title')}
        value={filter}
        onChange={setFilter}
        items={[
          { id: 'all', label: t('activity.all') },
          { id: 'unread', label: t('activity.unread') },
        ]}
        className="mb-4"
      />
      {query.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('a11y.loadingContent')}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-20 rounded-card" />
          ))}
        </div>
      ) : query.isError && items.length === 0 ? (
        <ErrorState compact onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState art="no-activity" title={filter === 'unread' ? t('activity.caughtUp') : t('activity.empty')} body={t('activity.emptyBody')} />
      ) : (
        <>
          <ul className="stagger flex flex-col gap-2">
            {items.map((n) => (
              <li key={n.id}>
                <Row item={n} onRead={(id) => void mark([id])} />
              </li>
            ))}
          </ul>
          {query.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={() => void query.fetchNextPage()} loading={query.isFetchingNextPage}>
                {t('activity.loadMore')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
