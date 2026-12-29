'use client';

import type { Conversation, Page } from '@irl/shared';
import { ArrowLeft, Bell, BellOff, CalendarDays, ExternalLink, MessageCircle, Users, Vote, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Img } from '@/components/motion/Img';
import { useCity } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { IconButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/dates';
import { routes } from '@/lib/routes';
import { ChatThread } from '../chat/ChatThread';
import { useApiErrorText } from '../lib/errors';
import { usePaged } from '../lib/paged';
import { LoadMore, RowsSkeleton } from '../ui/Layout';

const POLL_MS = 15_000;

const KIND_ICON: Record<Conversation['kind'], LucideIcon> = { dm: MessageCircle, plan: Vote, community: Users, event: CalendarDays };
const KIND_LABEL = { dm: 'social.inbox.kindDm', plan: 'social.inbox.kindPlan', community: 'social.inbox.kindCommunity', event: 'social.inbox.kindEvent' } as const;

export function conversationTargetHref(conversation: Conversation): string | null {
  const { kind, id, citySlug, slug, username } = conversation.target;
  if (kind === 'plan') return id ? routes.plan(id) : null;
  if (kind === 'user') return username ? routes.user(username) : null;
  if (!citySlug || !slug) return null;
  if (kind === 'community') return routes.community(citySlug, slug);
  if (kind === 'event') return routes.event(citySlug, slug);
  return null;
}

function ConversationAvatar({ conversation, size = 48 }: { conversation: Conversation; size?: 40 | 48 }) {
  const { user } = useSession();
  const other = conversation.kind === 'dm' ? conversation.participants.find((p) => p.id !== user?.id) : undefined;
  if (other) return <Avatar user={other} size={size} />;
  const Icon = KIND_ICON[conversation.kind];
  const fallback = (
    <span className="absolute inset-0 flex items-center justify-center bg-violet-soft text-violet">
      <Icon size={size / 2.2} aria-hidden="true" />
    </span>
  );
  return (
    <span className="relative block shrink-0 overflow-hidden rounded-full" style={{ width: size, height: size }}>
      {conversation.avatar ? <Img image={conversation.avatar} sizes={`${size}px`} ratio={1} credit="none" alt="" fallback={fallback} className="absolute inset-0" /> : fallback}
    </span>
  );
}

function Preview({ conversation }: { conversation: Conversation }) {
  const { t } = useI18n();
  const { user } = useSession();
  const last = conversation.lastMessage;
  if (!last) return <>{t(KIND_LABEL[conversation.kind])}</>;
  if (last.deleted) return <>{t('social.inbox.removed')}</>;
  if (last.sender && last.sender.id === user?.id) return <>{t('social.inbox.youPrefix', { text: last.body })}</>;
  if (last.sender && conversation.kind !== 'dm' && last.kind === 'text') return <>{`${last.sender.displayName}: ${last.body}`}</>;
  return <>{last.body}</>;
}

function Row({ conversation, active }: { conversation: Conversation; active: boolean }) {
  const { t, tn, locale } = useI18n();
  const { city } = useCity();
  const unread = conversation.unreadCount > 0 && !active;
  const last = conversation.lastMessage;
  return (
    <Link href={`/inbox/${conversation.id}`} aria-current={active ? 'page' : undefined} className={cn('press flex min-h-20 items-center gap-3 rounded-card p-3 transition-colors', active ? 'bg-accent-soft' : unread ? 'bg-raised shadow-card' : 'hover:bg-sunken')}>
      <ConversationAvatar conversation={conversation} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cn('truncate text-body', unread ? 'font-extrabold' : 'font-bold')}>{conversation.title}</span>
          {conversation.muted ? <BellOff size={14} className="shrink-0 text-fg-3" aria-label={t('social.inbox.muted')} /> : null}
        </span>
        <span className={cn('block truncate text-secondary', unread ? 'font-bold text-fg' : 'text-fg-2')}>
          <Preview conversation={conversation} />
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {last ? (
          <time dateTime={last.createdAt} suppressHydrationWarning className="text-caption text-fg-3">
            {timeAgo(last.createdAt, locale, city.timezone)}
          </time>
        ) : null}
        {unread ? (
          <span key={conversation.unreadCount} className="pop flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-extrabold text-on-accent">
            <span aria-hidden="true">{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</span>
            <span className="sr-only">{tn('social.inbox.unread', conversation.unreadCount)}</span>
          </span>
        ) : null}
      </span>
    </Link>
  );
}

function ThreadPane({ conversationId, conversation }: { conversationId: string; conversation?: Conversation }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [muted, setMuted] = useState(conversation?.muted ?? false);
  const [seenMuted, setSeenMuted] = useState(conversation?.muted);
  if (conversation && conversation.muted !== seenMuted) {
    setSeenMuted(conversation.muted);
    setMuted(conversation.muted);
  }
  const title = conversation?.title ?? t('social.inbox.title');
  const href = conversation ? conversationTargetHref(conversation) : null;

  const toggleMute = async () => {
    const next = !muted;
    setMuted(next);
    try {
      await browserApi().conversations.mute(conversationId, next);
    } catch (e) {
      setMuted(!next);
      toast({ tone: 'error', title: errorText(e) });
    }
  };

  return (
    <>
      <header className="flex items-center gap-2 border-b border-line px-2 py-2 sm:px-3">
        <Link href="/inbox" aria-label={t('social.inbox.back')} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-sunken lg:hidden">
          <ArrowLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
        </Link>
        {conversation ? <ConversationAvatar conversation={conversation} size={40} /> : null}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-body font-extrabold">{title}</h2>
          {conversation ? <p className="truncate text-caption text-fg-2">{t(KIND_LABEL[conversation.kind])}</p> : null}
        </div>
        <IconButton label={muted ? t('social.inbox.unmute') : t('social.inbox.mute')} aria-pressed={muted} onClick={() => void toggleMute()}>
          {muted ? <BellOff size={20} aria-hidden="true" /> : <Bell size={20} aria-hidden="true" />}
        </IconButton>
        {href ? (
          <Link href={href} aria-label={t('social.inbox.about', { title })} title={t('social.inbox.about', { title })} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-sunken">
            <ExternalLink size={20} aria-hidden="true" />
          </Link>
        ) : null}
      </header>
      <ChatThread key={conversationId} conversationId={conversationId} title={title} canModerate={conversation?.canModerate} className="flex-1" />
    </>
  );
}

/** Conversations on the left, the open one on the right (one at a time on phones). */
export function InboxView({ initial, activeId, initialActive }: { initial: Page<Conversation> | null; activeId?: string; initialActive?: Conversation }) {
  const { t } = useI18n();
  const list = usePaged({ queryKey: ['conversations'], fetch: (cursor) => browserApi().conversations.list(cursor), initial, refetchInterval: POLL_MS });
  const active = activeId ? (list.items.find((c) => c.id === activeId) ?? initialActive) : undefined;

  return (
    <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-4">
      <section aria-labelledby="inbox-heading" className={cn(activeId && 'hidden lg:block', 'lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto')}>
        <h1 id="inbox-heading" className="mb-3 text-headline">
          {t('social.inbox.title')}
        </h1>
        {list.isPending ? (
          <RowsSkeleton />
        ) : list.isError && list.items.length === 0 ? (
          <ErrorState compact onRetry={() => void list.refetch()} />
        ) : list.items.length === 0 ? (
          <EmptyState compact art="no-activity" title={t('social.inbox.empty')} body={t('social.inbox.emptyBody')} />
        ) : (
          <>
            <ul className="stagger flex flex-col gap-1">
              {list.items.map((conversation) => (
                <li key={conversation.id}>
                  <Row conversation={conversation} active={conversation.id === activeId} />
                </li>
              ))}
            </ul>
            <LoadMore hasMore={list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
          </>
        )}
      </section>
      <section
        aria-label={active?.title ?? t('social.inbox.selectTitle')}
        className={cn(
          'flex min-h-96 flex-col overflow-hidden rounded-xl bg-raised shadow-card',
          'h-[calc(100dvh-9rem-var(--irl-bottom-nav))] sm:h-[calc(100dvh-9rem)]',
          !activeId && 'hidden lg:flex',
        )}
      >
        {activeId ? (
          <ThreadPane key={activeId} conversationId={activeId} conversation={active} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <EmptyState compact art="no-activity" title={t('social.inbox.selectTitle')} body={t('social.inbox.selectBody')} />
          </div>
        )}
      </section>
    </div>
  );
}
