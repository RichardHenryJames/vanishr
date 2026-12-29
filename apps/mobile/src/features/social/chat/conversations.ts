import { useQuery } from '@tanstack/react-query';
import type { Conversation, Page } from '@irl/shared';
import { api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { keys } from '../kit/keys';
import { useInfinitePage } from '../kit/data';

export function useConversations(options: { enabled: boolean; refetchInterval?: number | false }) {
  return useInfinitePage(keys.conversations, (cursor) => api.conversations.list(cursor), options);
}

/** There is no single-conversation endpoint: look in the loaded list, then page through it. */
async function findConversation(id: string): Promise<Conversation | null> {
  const cached = queryClient
    .getQueryData<{ pages: Page<Conversation>[] }>(keys.conversations)
    ?.pages.flatMap((p) => p.items)
    .find((c) => c.id === id);
  if (cached) return cached;
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const result = await api.conversations.list(cursor);
    const found = result.items.find((c) => c.id === id);
    if (found) return found;
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return null;
}

export function useConversation(id: string, enabled: boolean) {
  return useQuery({ queryKey: keys.conversation(id), queryFn: () => findConversation(id), enabled, staleTime: 5 * 60_000 });
}
