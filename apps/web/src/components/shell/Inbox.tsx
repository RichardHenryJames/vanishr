'use client';

import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { useSession } from '@/components/providers/SessionProvider';
import { useT } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { NAV } from '@/lib/routes';

/** Unread messages across recent, unmuted chats. Polls once a minute. */
export function useUnreadMessages(): number {
  const { status } = useSession();
  const { data } = useQuery({
    queryKey: ['conversations', 'unread'],
    queryFn: async () => (await browserApi().conversations.list()).items.reduce((sum, c) => sum + (c.muted ? 0 : c.unreadCount), 0),
    enabled: status === 'authenticated',
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  return status === 'authenticated' ? (data ?? 0) : 0;
}

export function UnreadBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span aria-hidden="true" key={count} className={cn('pop flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-extrabold leading-none text-on-accent ring-2 ring-bg', className)}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** The phone header's way into messages (the side rail carries it from 640 px). */
export function InboxButton({ className }: { className?: string }) {
  const { t, tn } = useT();
  const { status } = useSession();
  const count = useUnreadMessages();
  if (status !== 'authenticated') return null;
  return (
    <Link href={NAV.inbox} aria-label={count > 0 ? tn('social.nav.inboxUnread', count) : t('social.nav.inbox')} className={cn('press relative flex h-11 w-11 items-center justify-center rounded-full text-fg hover:bg-sunken', className)}>
      <MessageCircle size={22} aria-hidden="true" />
      <UnreadBadge count={count} className="absolute end-1 top-1" />
    </Link>
  );
}
