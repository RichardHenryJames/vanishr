import { useQuery } from '@tanstack/react-query';
import type { Conversation, Page } from '@irl/shared';
import { api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { keys } from '../kit/keys';
import { useInfinitePage } from '../kit/data';

export function useConversations(options: { enabled: boolean; refetchInterval?: number | false }) {
  return useInfinitePage(keys.conversations, (cursor) => api.conversations.list(cursor), options);
}

const fromList = (id: string) =>
  queryClient
    .getQueryData<{ pages: Page<Conversation>[] }>(keys.conversations)
    ?.pages.flatMap((p) => p.items)
    .find((c) => c.id === id);

export function useConversation(id: string, enabled: boolean) {
  return useQuery({ queryKey: keys.conversation(id), queryFn: () => api.conversations.get(id), enabled, staleTime: 60_000, placeholderData: () => fromList(id) });
}
