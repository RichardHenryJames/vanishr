'use client';

import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/components/providers/SessionProvider';
import { browserApi } from '@/lib/api/browser';

/** Unread notifications for the Activity destination (signed in only). Polls once a minute. */
export function useUnreadNotifications(): number {
  const { status } = useSession();
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => browserApi().notifications.unreadCount(),
    enabled: status === 'authenticated',
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  return status === 'authenticated' ? (data?.count ?? 0) : 0;
}
