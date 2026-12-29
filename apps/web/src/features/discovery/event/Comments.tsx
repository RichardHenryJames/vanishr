'use client';

import { ApiError, type Comment } from '@irl/shared';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { CornerDownRight, Send, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { haptic } from '@/components/motion/haptics';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/dates';
import { ReportButton } from '../shared/ReportButton';

const MAX = 1000;

type Page = { items: Comment[]; nextCursor: string | null };
type Pages = InfiniteData<Page, string | undefined>;

export interface Threaded {
  comment: Comment;
  replies: Comment[];
}

/** The API lists newest first and flat. Threads are built from what is loaded; replies read oldest first. */
export function threadComments(items: readonly Comment[]): Threaded[] {
  const ids = new Set(items.map((c) => c.id));
  const roots = items.filter((c) => !c.parentId || !ids.has(c.parentId));
  return roots.map((comment) => ({ comment, replies: items.filter((r) => r.parentId === comment.id).reverse() }));
}

interface CommentsProps {
  eventId: string;
  count: number;
  timezone: string;
  /** Server truth: comments are only accepted on published, completed or cancelled events. */
  open: boolean;
}

export function Comments({ eventId, count, timezone, open }: CommentsProps) {
  const { t, locale } = useI18n();
  const gate = useAuthGate();
  const toast = useToast();
  const { user, status } = useSession();
  const client = useQueryClient();
  const key = ['comments', eventId] as const;
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [posting, setPosting] = useState(false);
  const [doomed, setDoomed] = useState<Comment | null>(null);
  const [delta, setDelta] = useState(0);

  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => browserApi().events.comments(eventId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const threads = threadComments(items);
  const total = Math.max(items.length, count + delta);

  const edit = (change: (items: Comment[], page: number) => Comment[]) =>
    client.setQueryData<Pages>(key, (data) => (data ? { ...data, pages: data.pages.map((p, i) => ({ ...p, items: change(p.items, i) })) } : data));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (!text || posting) return;
    if (!gate.require(t('discovery.comments.signInReason')) || !user) return;
    const parent = replyTo;
    const temp: Comment = { id: `pending-${Date.now()}`, user, body: text, createdAt: new Date().toISOString(), parentId: parent ? (parent.parentId ?? parent.id) : null, canDelete: false };
    setPosting(true);
    setBody('');
    setReplyTo(null);
    edit((list, i) => (i === 0 ? [temp, ...list] : list));
    try {
      const saved = await browserApi().events.addComment(eventId, text, parent?.id);
      haptic('success');
      edit((list) => list.map((c) => (c.id === temp.id ? saved : c)));
      setDelta((d) => d + 1);
    } catch (error) {
      haptic('warning');
      edit((list) => list.filter((c) => c.id !== temp.id));
      setBody(text);
      setReplyTo(parent);
      toast({ tone: 'error', title: error instanceof ApiError && error.status === 429 ? t('auth.rateLimited') : t('discovery.comments.failed') });
    } finally {
      setPosting(false);
    }
  };

  const remove = async (comment: Comment) => {
    setDoomed(null);
    const before = client.getQueryData<Pages>(key);
    edit((list) => list.filter((c) => c.id !== comment.id));
    try {
      await browserApi().events.removeComment(eventId, comment.id);
      setDelta((d) => d - 1);
      toast({ tone: 'success', title: t('discovery.comments.deleted') });
    } catch {
      client.setQueryData(key, before);
      toast({ tone: 'error', title: t('discovery.comments.deleteFailed') });
    }
  };

  const row = (comment: Comment, reply: boolean) => (
    <div className={cn('flex gap-3 py-3', comment.id.startsWith('pending-') && 'opacity-60')}>
      <Avatar user={comment.user} size={reply ? 28 : 40} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-meta font-extrabold">{comment.user.displayName}</span>
          <time dateTime={comment.createdAt} className="text-caption text-fg-3" suppressHydrationWarning>
            {timeAgo(comment.createdAt, locale, timezone)}
          </time>
        </p>
        <p className="whitespace-pre-line break-words text-body">{comment.body}</p>
        {open && !comment.id.startsWith('pending-') ? (
          <button type="button" onClick={() => setReplyTo(comment)} className="-ms-2 min-h-9 rounded-control px-2 text-caption font-extrabold text-fg-2 hover:bg-sunken hover:text-fg">
            {t('discovery.comments.reply')}
          </button>
        ) : null}
      </div>
      {comment.canDelete ? (
        <button type="button" onClick={() => setDoomed(comment)} aria-label={t('discovery.comments.delete')} title={t('discovery.comments.delete')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-3 hover:bg-sunken hover:text-danger">
          <Trash2 size={16} aria-hidden="true" />
        </button>
      ) : status === 'authenticated' && comment.user.id !== user?.id && !comment.id.startsWith('pending-') ? (
        <ReportButton targetType="comment" targetId={comment.id} name={comment.body.slice(0, 60)} label={t('discovery.comments.reportComment')} compact />
      ) : null}
    </div>
  );

  return (
    <section aria-labelledby="event-comments">
      <h2 id="event-comments" className="mb-3 text-section">
        {t('discovery.comments.title')}
        {total > 0 ? <span className="ms-2 text-fg-3 tabular">{total}</span> : null}
      </h2>

      {!open ? (
        <p className="mb-3 text-secondary text-fg-2">{t('discovery.comments.closed')}</p>
      ) : status === 'authenticated' || status === 'loading' ? (
        <form onSubmit={submit} className="mb-3 rounded-card bg-raised p-3 shadow-card">
          {replyTo ? (
            <p className="mb-2 flex items-center justify-between gap-2 rounded-control bg-sunken py-1 pe-1 ps-3 text-caption font-bold text-fg-2">
              <span className="truncate">{t('discovery.comments.replyTo', { name: replyTo.user.displayName })}</span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label={t('discovery.comments.cancelReply')} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-line">
                <X size={14} aria-hidden="true" />
              </button>
            </p>
          ) : null}
          <label className="sr-only" htmlFor="comment-body">
            {t('discovery.comments.label')}
          </label>
          <textarea
            id="comment-body"
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX))}
            rows={body.length > 80 || body.includes('\n') ? 4 : 2}
            placeholder={t('discovery.comments.placeholder')}
            className="w-full resize-none rounded-control bg-transparent px-1 text-body placeholder:text-fg-3 focus-visible:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-caption text-fg-3">{body.length > MAX - 200 ? t('discovery.comments.remaining', { count: MAX - body.length }) : ''}</span>
            <Button type="submit" size="sm" disabled={!body.trim()} loading={posting} loadingLabel={t('discovery.comments.posting')} leading={<Send size={14} aria-hidden="true" />}>
              {t('discovery.comments.post')}
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" full onClick={() => gate.open(t('discovery.comments.signInReason'))} className="mb-3">
          {t('discovery.comments.signIn')}
        </Button>
      )}

      {query.isPending ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <span className="sr-only">{t('a11y.loadingContent')}</span>
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-3">
              <div className="skeleton h-10 w-10 !rounded-full" />
              <div className="flex-1">
                <div className="skeleton h-3.5 w-32" />
                <div className="skeleton mt-2 h-3.5 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : query.isError && items.length === 0 ? (
        <p role="alert" className="flex items-center justify-between gap-3 text-secondary text-fg-2">
          {t('discovery.comments.loadFailed')}
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </Button>
        </p>
      ) : threads.length === 0 ? (
        open ? <p className="text-secondary text-fg-2">{t('discovery.comments.none')}</p> : null
      ) : (
        <ul className="divide-y divide-line">
          {threads.map(({ comment, replies }) => (
            <li key={comment.id} className="reveal">
              {row(comment, false)}
              {replies.length > 0 ? (
                <ul className="mb-2 ms-5 border-s-2 border-line ps-4">
                  {replies.map((r) => (
                    <li key={r.id} className="relative">
                      <CornerDownRight size={12} aria-hidden="true" className="absolute -start-3.5 top-5 text-fg-3 rtl:-scale-x-100" />
                      {row(r, true)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage ? (
        <div className="mt-3 flex justify-center">
          <Button variant="secondary" size="sm" loading={query.isFetchingNextPage} loadingLabel={t('common.loading')} onClick={() => void query.fetchNextPage()}>
            {t('discovery.comments.older')}
          </Button>
        </div>
      ) : null}

      <Dialog
        open={doomed !== null}
        onClose={() => setDoomed(null)}
        title={t('discovery.comments.deleteConfirm')}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDoomed(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" onClick={() => doomed && void remove(doomed)}>
              {t('common.remove')}
            </Button>
          </>
        }
      />
    </section>
  );
}
