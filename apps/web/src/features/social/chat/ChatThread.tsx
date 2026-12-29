'use client';

import type { Message } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowDown, Check, Clock, Flag, RotateCcw, SendHorizontal, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { prefersReducedMotion } from '@/components/motion/useReducedMotion';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { errorStatus, useApiErrorText } from '../lib/errors';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Menu, type MenuItem } from '../ui/Menu';
import { useReport } from '../ui/ReportDialog';

const POLL_MS = 4000;
const MAX = 2000;

interface Thread {
  items: Message[];
  hasOlder: boolean;
}

interface Pending {
  clientMsgId: string;
  body: string;
  failed: boolean;
}

export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export const newClientId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));

function timeOf(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

function dayOf(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
}

export interface ChatThreadProps {
  conversationId: string;
  title: string;
  /** Sizes the box: the list scrolls inside it. */
  className?: string;
  /** May remove other people's messages too. */
  canModerate?: boolean;
}

/**
 * Messages with live-feeling polling (new ones slide in), optimistic sending with retry, read receipts to the server, older pages
 * on demand, and delete/report per message.
 */
export function ChatThread({ conversationId, title, className, canModerate }: ChatThreadProps) {
  const { t, locale } = useI18n();
  const { user } = useSession();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const { report, dialog } = useReport();
  const key = ['messages', conversationId] as const;
  const ticks = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const restore = useRef<number | null>(null);
  const markedUpTo = useRef(0);
  const [unseen, setUnseen] = useState(false);
  const [away, setAway] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [readOnly, setReadOnly] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [doomed, setDoomed] = useState<Message | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [openedAt] = useState(() => Date.now());

  const query = useQuery<Thread>({
    queryKey: key,
    queryFn: async () => {
      const before = client.getQueryData<Thread>(key);
      const last = before?.items.at(-1)?.id;
      // Mostly ask for what is new; every few ticks re-read the latest page so deletions show up too.
      const full = last === undefined || ticks.current++ % 8 === 7;
      const page = await browserApi().conversations.messages(conversationId, full ? { limit: 40 } : { after: last, limit: 50 });
      const latest = client.getQueryData<Thread>(key);
      return { items: mergeMessages(latest?.items ?? [], page.items), hasOlder: latest?.hasOlder ?? page.hasMore };
    },
    refetchInterval: POLL_MS,
    staleTime: 0,
  });

  const items = query.data?.items ?? [];
  const lastId = items.at(-1)?.id ?? 0;
  const waiting = pending.filter((p) => !items.some((m) => m.clientMsgId === p.clientMsgId));

  const toBottom = useCallback((smooth: boolean) => {
    const el = scroller.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  }, []);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (restore.current !== null) {
      el.scrollTop = el.scrollHeight - restore.current;
      restore.current = null;
    } else if (stick.current) toBottom(false);
  }, [items.length, waiting.length, toBottom]);

  // A message from someone else arriving while the reader has scrolled up raises the "new messages" pill.
  const [seenTop, setSeenTop] = useState(lastId);
  if (lastId !== seenTop) {
    setSeenTop(lastId);
    const newest = items.at(-1);
    if (away && seenTop !== 0 && newest?.sender?.id !== user?.id) setUnseen(true);
  }

  useEffect(() => {
    if (!lastId || markedUpTo.current >= lastId || document.visibilityState !== 'visible') return;
    markedUpTo.current = lastId;
    browserApi()
      .conversations.markRead(conversationId, lastId)
      .then(() => client.invalidateQueries({ queryKey: ['conversations'] }))
      .catch(() => {
        markedUpTo.current = 0;
      });
  }, [client, conversationId, lastId]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (away === stick.current) setAway(!stick.current);
    if (stick.current && unseen) setUnseen(false);
  };

  const older = async () => {
    const first = items[0]?.id;
    if (first === undefined) return;
    setLoadingOlder(true);
    try {
      const page = await browserApi().conversations.messages(conversationId, { before: first, limit: 40 });
      restore.current = (scroller.current?.scrollHeight ?? 0) - (scroller.current?.scrollTop ?? 0);
      client.setQueryData<Thread>(key, (data) => ({ items: mergeMessages(data?.items ?? [], page.items), hasOlder: page.hasMore }));
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setLoadingOlder(false);
    }
  };

  const deliver = async (message: Pending) => {
    setPending((list) => [...list.filter((p) => p.clientMsgId !== message.clientMsgId), { ...message, failed: false }]);
    try {
      const sent = await browserApi().conversations.send(conversationId, { body: message.body, clientMsgId: message.clientMsgId });
      client.setQueryData<Thread>(key, (data) => ({ items: mergeMessages(data?.items ?? [], [sent]), hasOlder: data?.hasOlder ?? false }));
      setPending((list) => list.filter((p) => p.clientMsgId !== message.clientMsgId));
      void client.invalidateQueries({ queryKey: ['conversations'] });
    } catch (e) {
      const status = errorStatus(e);
      if (status === 409 || status === 403 || status === 404) setReadOnly(status === 409 ? t('social.inbox.readOnly') : t('social.inbox.blocked'));
      else if (status === 429) toast({ tone: 'error', title: errorText(e) });
      haptic('warning');
      setPending((list) => list.map((p) => (p.clientMsgId === message.clientMsgId ? { ...p, failed: true } : p)));
    }
  };

  const send = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    stick.current = true;
    haptic('light');
    void deliver({ clientMsgId: newClientId(), body, failed: false });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };

  const remove = async (message: Message) => {
    await browserApi().conversations.removeMessage(conversationId, message.id);
    client.setQueryData<Thread>(key, (data) => data && { ...data, items: data.items.map((m) => (m.id === message.id ? { ...m, deleted: true, body: '' } : m)) });
  };

  const actions = (message: Message, mine: boolean): MenuItem[] => {
    if (message.deleted) return [];
    const remove: MenuItem = { id: 'delete', label: t('social.inbox.delete'), icon: Trash2, danger: true, onSelect: () => setDoomed(message) };
    if (mine) return [remove];
    const flag: MenuItem = { id: 'report', label: t('social.inbox.report'), icon: Flag, onSelect: () => report({ type: 'message', id: String(message.id) }) };
    return canModerate ? [flag, remove] : [flag];
  };

  // Day separators and repeated-name hiding, worked out from the neighbouring message.
  const rows = items.map((message, i) => {
    const before = items[i - 1];
    const day = dayOf(message.createdAt, locale);
    const showDay = !before || dayOf(before.createdAt, locale) !== day;
    const mine = message.sender?.id === user?.id && message.kind === 'text';
    const showName = !mine && message.sender !== null && (before?.sender?.id !== message.sender.id || showDay);
    return { message, day, showDay, mine, showName, fresh: Date.parse(message.createdAt) > openedAt };
  });

  return (
    <div className={cn('relative flex min-h-0 flex-col', className)}>
      <div ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-label={t('social.inbox.log', { title })} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 sm:px-4">
        {query.data?.hasOlder ? (
          <div className="flex justify-center py-1">
            <Button variant="ghost" size="sm" loading={loadingOlder} onClick={() => void older()}>
              {t('social.inbox.older')}
            </Button>
          </div>
        ) : null}
        {query.isPending ? (
          <div className="flex flex-col gap-3 py-4" role="status" aria-label={t('a11y.loadingContent')}>
            {[60, 45, 70, 38].map((width, i) => (
              <div key={i} className={cn('skeleton h-10 rounded-2xl', i % 2 ? 'self-end' : 'self-start')} style={{ width: `${width}%` }} />
            ))}
          </div>
        ) : query.isError && items.length === 0 ? (
          <ErrorState compact onRetry={() => void query.refetch()} />
        ) : items.length === 0 && waiting.length === 0 ? (
          <p className="py-10 text-center text-secondary font-semibold text-fg-2">{t('social.inbox.noMessages')}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {rows.map(({ message, day, showDay, mine, showName, fresh }) => {
              return (
                <li key={message.id} className={cn(fresh && 'reveal')}>
                  {showDay ? <p className="py-2 text-center text-caption font-bold text-fg-3">{day}</p> : null}
                  {message.kind === 'system' ? (
                    <p className="mx-auto my-1 w-fit max-w-[90%] rounded-full bg-sunken px-3 py-1 text-center text-caption font-bold text-fg-2">{message.body}</p>
                  ) : (
                    <div className={cn('group flex items-end gap-2', mine && 'flex-row-reverse', showName && 'mt-2')}>
                      {!mine ? <span className="w-8 shrink-0">{showName && message.sender ? <Avatar user={message.sender} size={32} /> : null}</span> : null}
                      <div className={cn('max-w-[78%] rounded-2xl px-3.5 py-2', mine ? 'rounded-ee-md bg-accent text-on-accent' : 'rounded-es-md bg-sunken text-fg')}>
                        {showName && message.sender ? <p className="text-caption font-extrabold text-fg-2">{message.sender.displayName}</p> : null}
                        <p className={cn('whitespace-pre-wrap break-words text-body', message.deleted && 'italic opacity-70')}>
                          {!mine && !showName && message.sender ? <span className="sr-only">{t('social.inbox.from', { name: message.sender.displayName })}: </span> : null}
                          {message.deleted ? t('social.inbox.removed') : message.body}
                        </p>
                        <p className={cn('mt-0.5 flex items-center justify-end gap-1 text-[11px] font-semibold', mine ? 'opacity-70' : 'text-fg-3')}>
                          <time dateTime={message.createdAt}>{timeOf(message.createdAt, locale)}</time>
                          {mine ? <Check size={12} aria-label={t('social.inbox.sent')} /> : null}
                        </p>
                      </div>
                      <div className="opacity-60 focus-within:opacity-100 group-hover:opacity-100 [@media(pointer:fine)]:opacity-0">
                      <Menu items={actions(message, mine)} label={t('social.common.moreOptions')} />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {waiting.map((message) => (
              <li key={message.clientMsgId} className="reveal flex flex-col items-end">
                <div className={cn('max-w-[78%] rounded-2xl rounded-ee-md bg-accent px-3.5 py-2 text-on-accent', !message.failed && 'opacity-80')}>
                  <p className="whitespace-pre-wrap break-words text-body">{message.body}</p>
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] font-semibold opacity-70">
                    {message.failed ? <AlertCircle size={12} aria-hidden="true" /> : <Clock size={12} aria-hidden="true" />}
                    {message.failed ? t('social.inbox.failed') : t('social.inbox.sending')}
                  </p>
                </div>
                {message.failed ? (
                  <Button variant="ghost" size="sm" onClick={() => void deliver(message)} leading={<RotateCcw size={14} aria-hidden="true" />}>
                    {t('common.retry')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      {unseen ? (
        <button
          type="button"
          onClick={() => {
            setUnseen(false);
            setAway(false);
            stick.current = true;
            toBottom(true);
          }}
          className="press pop absolute bottom-20 start-1/2 inline-flex min-h-11 -translate-x-1/2 items-center gap-1.5 rounded-full bg-inverse px-4 text-meta font-extrabold text-inverse-fg shadow-raised"
        >
          <ArrowDown size={16} aria-hidden="true" />
          {t('social.inbox.newMessages')}
        </button>
      ) : null}
      <div className="border-t border-line bg-raised p-2 sm:p-3">
        {readOnly ? (
          <p role="status" className="py-2 text-center text-secondary font-bold text-fg-2">
            {readOnly}
          </p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex items-end gap-2"
          >
            <label className="sr-only" htmlFor={`msg-${conversationId}`}>
              {t('social.inbox.placeholder')}
            </label>
            <textarea
              id={`msg-${conversationId}`}
              rows={1}
              value={draft}
              maxLength={MAX}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('social.inbox.placeholder')}
              className="max-h-32 min-h-12 flex-1 resize-none rounded-3xl border border-line-strong bg-bg px-4 py-3 text-body [field-sizing:content] focus-visible:border-fg"
            />
            <button type="submit" disabled={!draft.trim()} aria-label={t('social.inbox.send')} className="press flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-opacity disabled:opacity-40">
              <SendHorizontal size={20} aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
      {dialog}
      <ConfirmDialog
        open={doomed !== null}
        onClose={() => setDoomed(null)}
        title={t('social.inbox.deleteTitle')}
        body={t('social.inbox.deleteBody')}
        confirmLabel={t('social.common.delete')}
        danger
        onConfirm={() => remove(doomed!)}
      />
    </div>
  );
}
