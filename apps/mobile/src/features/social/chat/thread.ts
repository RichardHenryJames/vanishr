import * as Crypto from 'expo-crypto';
import { ApiError, type Message, type Page, type Conversation } from '@irl/shared';
import type { InfiniteData } from '@tanstack/react-query';
import { api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { createStore } from '@/state/createStore';
import { haptics } from '@/util/haptics';
import { keys } from '../kit/keys';

export interface Thread {
  items: Message[];
  hasOlder: boolean;
}

export const threadKey = (id: string) => ['thread', id] as const;

/** Union by id, ascending; newer copies (for example a deletion) replace older ones. */
export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  if (!incoming.length) return current;
  const byId = new Map(current.map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, m));
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** First load reads the newest page; every later run (the poll) only asks for what is newer. */
export async function fetchThread(id: string): Promise<Thread> {
  const key = threadKey(id);
  const before = queryClient.getQueryData<Thread>(key);
  if (!before) {
    const latest = await api.conversations.messages(id, { limit: 40 });
    return { items: latest.items, hasOlder: latest.hasMore };
  }
  let after = before.items.at(-1)?.id ?? 0;
  let fresh: Message[] = [];
  for (let page = 0; page < 5; page++) {
    const result = await api.conversations.messages(id, { after, limit: 50 });
    fresh = fresh.concat(result.items);
    after = result.items.at(-1)?.id ?? after;
    if (!result.hasMore) break;
  }
  const current = queryClient.getQueryData<Thread>(key) ?? before;
  return { ...current, items: mergeMessages(current.items, fresh) };
}

/** Re-reads the newest page so deletions made elsewhere show up. */
export async function resyncThread(id: string) {
  const latest = await api.conversations.messages(id, { limit: 40 });
  queryClient.setQueryData<Thread>(threadKey(id), (t) => (t ? { ...t, items: mergeMessages(t.items, latest.items) } : { items: latest.items, hasOlder: latest.hasMore }));
}

export async function loadOlder(id: string) {
  const first = queryClient.getQueryData<Thread>(threadKey(id))?.items[0];
  if (!first) return;
  const result = await api.conversations.messages(id, { before: first.id, limit: 40 });
  queryClient.setQueryData<Thread>(threadKey(id), (t) => (t ? { items: mergeMessages(result.items, t.items), hasOlder: result.hasMore } : t));
}

export interface Outgoing {
  clientMsgId: string;
  conversationId: string;
  body: string;
  createdAt: string;
  status: 'sending' | 'failed';
}

export type SendBlock = 'readonly' | 'blocked' | 'rate';

export const outbox = createStore<{ items: Outgoing[]; blocked: Record<string, SendBlock | undefined> }>({ items: [], blocked: {} });

const remove = (clientMsgId: string) => outbox.set((s) => ({ items: s.items.filter((o) => o.clientMsgId !== clientMsgId) }));

function patchConversation(id: string, patch: Partial<Conversation>) {
  queryClient.setQueryData<InfiniteData<Page<Conversation>>>(keys.conversations, (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((c) => (c.id === id ? { ...c, ...patch } : c)) })) } : data,
  );
}

async function deliver(item: Outgoing) {
  try {
    const message = await api.conversations.send(item.conversationId, { body: item.body, clientMsgId: item.clientMsgId });
    queryClient.setQueryData<Thread>(threadKey(item.conversationId), (t) => (t ? { ...t, items: mergeMessages(t.items, [message]) } : { items: [message], hasOlder: false }));
    remove(item.clientMsgId);
    patchConversation(item.conversationId, { lastMessage: message });
  } catch (error) {
    haptics.error();
    if (error instanceof ApiError && (error.status === 409 || error.code === 'blocked' || error.status === 403)) {
      const reason: SendBlock = error.status === 409 ? 'readonly' : 'blocked';
      outbox.set((s) => ({ blocked: { ...s.blocked, [item.conversationId]: reason } }));
    }
    outbox.set((s) => ({ items: s.items.map((o) => (o.clientMsgId === item.clientMsgId ? { ...o, status: 'failed' } : o)) }));
    if (error instanceof ApiError && error.status === 429) outbox.set((s) => ({ blocked: { ...s.blocked, [item.conversationId]: 'rate' } }));
  }
}

/** Optimistic send: the bubble appears at once and keeps its client id, so a retry never duplicates it. */
export function sendMessage(conversationId: string, body: string) {
  const item: Outgoing = { clientMsgId: Crypto.randomUUID(), conversationId, body, createdAt: new Date().toISOString(), status: 'sending' };
  outbox.set((s) => ({ items: [...s.items, item], blocked: { ...s.blocked, [conversationId]: undefined } }));
  haptics.tick();
  void deliver(item);
}

export function retryMessage(clientMsgId: string) {
  const item = outbox.get().items.find((o) => o.clientMsgId === clientMsgId);
  if (!item) return;
  outbox.set((s) => ({ items: s.items.map((o) => (o.clientMsgId === clientMsgId ? { ...o, status: 'sending' } : o)) }));
  void deliver(item);
}

export const discardMessage = remove;

export async function markRead(conversationId: string, lastMessageId: number) {
  patchConversation(conversationId, { unreadCount: 0 });
  await api.conversations.markRead(conversationId, lastMessageId).catch(() => undefined);
  void queryClient.invalidateQueries({ queryKey: keys.unread });
  void queryClient.invalidateQueries({ queryKey: keys.unreadChats });
}

export async function setMuted(conversation: Conversation, muted: boolean) {
  patchConversation(conversation.id, { muted });
  queryClient.setQueryData(keys.conversation(conversation.id), { ...conversation, muted });
  try {
    await api.conversations.mute(conversation.id, muted);
    void queryClient.invalidateQueries({ queryKey: keys.unreadChats });
  } catch (error) {
    patchConversation(conversation.id, { muted: !muted });
    queryClient.setQueryData(keys.conversation(conversation.id), conversation);
    throw error;
  }
}
