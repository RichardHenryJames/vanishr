'use client';

import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useSession } from '@/components/providers/SessionProvider';
import { useT } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { NAV } from '@/lib/routes';

/** Bell with an unread badge (signed in only). Polls once a minute; the badge count pops when it changes. */
export function NotificationsBell() {
  const { t, tn } = useT();
  const { status } = useSession();
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => browserApi().notifications.unreadCount(),
    enabled: status === 'authenticated',
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const count = status === 'authenticated' ? (data?.count ?? 0) : 0;
  return (
    <Link href={NAV.activity} aria-label={count > 0 ? tn('nav.notificationsUnread', count) : t('nav.notifications')} className="press relative flex h-11 w-11 items-center justify-center rounded-full text-fg hover:bg-sunken">
      <Bell size={22} aria-hidden="true" />
      {count > 0 ? (
        <span key={count} className="pop absolute end-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-extrabold leading-none text-on-accent ring-2 ring-bg">
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
