'use client';

import { userPath, type CommunityDetail, type CommunityPost, type EventCard as EventCardData, type ImageRef, type Page } from '@irl/shared';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { CalendarPlus, Flag, ImagePlus, Pin, PinOff, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { Img } from '@/components/motion/Img';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button, IconButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { timeAgo } from '@/lib/dates';
import { socialApi } from '../lib/api';
import { useDraft, useIsClient } from '../lib/drafts';
import { errorStatus, useApiErrorText } from '../lib/errors';
import { usePaged } from '../lib/paged';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EntityPickerSheet } from '../ui/EntitySearch';
import { ImageUploader } from '../ui/ImageUploader';
import { LoadMore, RowsSkeleton } from '../ui/Layout';
import { Menu, type MenuItem } from '../ui/Menu';
import { useReport } from '../ui/ReportDialog';
import { TextArea } from '../ui/TextArea';

const MAX = 2000;
type Cache = InfiniteData<Page<CommunityPost>, string | undefined>;

interface Draft {
  body: string;
  image: ImageRef | null;
  event: EventCardData | null;
}

const emptyDraft = (): Draft => ({ body: '', image: null, event: null });

function Composer({ community, onPosted }: { community: CommunityDetail; onPosted: (post: CommunityPost) => void }) {
  const { t } = useI18n();
  const { user } = useSession();
  const toast = useToast();
  const errorText = useApiErrorText();
  const draft = useDraft(`post-${community.id}-${user?.id ?? ''}`, emptyDraft);
  const [photo, setPhoto] = useState(Boolean(draft.value.image));
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { body, image, event } = draft.value;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    const payload = { body: body.trim(), imageId: image?.id, eventId: event?.id };
    setBusy(true);
    setError(null);
    try {
      const post = await socialApi.createPost(community.id, payload, draft.keyFor(payload));
      haptic('success');
      draft.reset();
      setPhoto(false);
      onPosted(post);
      toast({ tone: 'success', title: t('social.communities.posted') });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl bg-raised p-4 shadow-card">
      <div className="flex gap-3">
        {user ? <Avatar user={user} size={40} /> : null}
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t('social.communities.composer', { name: community.name })}</span>
          <TextArea
            rows={2}
            maxLength={MAX}
            value={body}
            onChange={(e) => draft.patch({ body: e.target.value })}
            placeholder={t('social.communities.composer', { name: community.name })}
            className="[field-sizing:content] max-h-64"
          />
        </label>
      </div>
      {photo ? (
        <div className="mt-3">
          <ImageUploader label={t('social.communities.addPhoto')} aspect={4 / 3} value={image} onChange={(next) => draft.patch({ image: next })} />
        </div>
      ) : null}
      {event ? (
        <div className="relative mt-3">
          <EventCard event={event} variant="compact" />
          <IconButton label={t('social.communities.removeAttachment')} variant="raised" className="absolute -end-2 -top-2 z-20" onClick={() => draft.patch({ event: null })}>
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-secondary font-bold text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-1">
        <Button variant="ghost" size="sm" aria-pressed={photo} onClick={() => setPhoto((v) => !v)} leading={<ImagePlus size={16} aria-hidden="true" />}>
          {t('social.communities.addPhoto')}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setPicking(true)} leading={<CalendarPlus size={16} aria-hidden="true" />}>
          {t('social.communities.linkEvent')}
        </Button>
        <span className="ms-auto flex items-center gap-2">
          {body.length > MAX - 200 ? <span className="text-caption text-fg-3">{MAX - body.length}</span> : null}
          <Button type="submit" size="sm" loading={busy} disabled={!body.trim()}>
            {t('social.communities.post')}
          </Button>
        </span>
      </div>
      <EntityPickerSheet
        open={picking}
        onClose={() => setPicking(false)}
        title={t('social.search.eventTitle')}
        kinds={['event']}
        citySlug={community.citySlug}
        onPick={(picked) => {
          if (picked.type === 'event') draft.patch({ event: picked.event });
          setPicking(false);
        }}
      />
    </form>
  );
}

function PostItem({ community, post, onPin, onDelete, onReport }: { community: CommunityDetail; post: CommunityPost; onPin: (pinned: boolean) => void; onDelete: () => void; onReport: () => void }) {
  const { t, locale } = useI18n();
  const { user } = useSession();
  const items: MenuItem[] = [];
  if (community.canModerate) items.push({ id: 'pin', label: post.pinned ? t('social.communities.unpin') : t('social.communities.pin'), icon: post.pinned ? PinOff : Pin, onSelect: () => onPin(!post.pinned) });
  if (post.canDelete) items.push({ id: 'delete', label: t('social.communities.deletePost'), icon: Trash2, danger: true, onSelect: onDelete });
  if (post.author.id !== user?.id) items.push({ id: 'report', label: t('social.report.action'), icon: Flag, onSelect: onReport });
  return (
    <article aria-label={t('social.communities.postBy', { name: post.author.displayName })} className="rounded-xl bg-raised p-4 shadow-card">
      <header className="flex items-center gap-3">
        <Avatar user={post.author} size={40} />
        <div className="min-w-0 flex-1">
          <Link href={userPath(post.author.username)} className="block truncate text-body font-extrabold hover:underline">
            {post.author.displayName}
          </Link>
          <time dateTime={post.createdAt} suppressHydrationWarning className="text-caption text-fg-3">
            {timeAgo(post.createdAt, locale, 'Asia/Kolkata')}
          </time>
        </div>
        {post.pinned ? (
          <Badge tone="violet" icon={<Pin size={11} aria-hidden="true" />}>
            {t('social.communities.pinned')}
          </Badge>
        ) : null}
        <Menu items={items} label={t('social.common.moreOptions')} />
      </header>
      <p className="mt-3 whitespace-pre-wrap break-words text-body">{post.body}</p>
      {post.image ? <Img image={post.image} sizes="(min-width: 768px) 640px, 100vw" alt={post.image.alt ?? t('social.communities.postImage', { name: post.author.displayName })} className="mt-3 max-h-[520px] rounded-card" /> : null}
      {post.event ? (
        <div className="mt-3">
          <EventCard event={post.event} variant="compact" className="border border-line" />
        </div>
      ) : null}
    </article>
  );
}

export function CommunityFeed({ community }: { community: CommunityDetail }) {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const isClient = useIsClient();
  const { report, dialog } = useReport();
  const [doomed, setDoomed] = useState<CommunityPost | null>(null);
  const key = ['community-posts', community.id];
  const posts = usePaged({ queryKey: key, fetch: (cursor) => browserApi().communities.posts(community.id, cursor), refetchInterval: 30_000 });
  const member = community.me?.status === 'active';

  const pin = async (post: CommunityPost, pinned: boolean) => {
    try {
      await (pinned ? browserApi().communities.pinPost(community.id, post.id) : browserApi().communities.unpinPost(community.id, post.id));
      await client.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ tone: 'error', title: errorStatus(e) === 409 ? t('social.communities.pinLimit') : errorText(e) });
    }
  };

  const prepend = (post: CommunityPost) =>
    client.setQueryData<Cache>(key, (data) => {
      if (!data) return data;
      const [first, ...rest] = data.pages;
      const pinned = first!.items.filter((p) => p.pinned);
      const others = first!.items.filter((p) => !p.pinned && p.id !== post.id);
      return { ...data, pages: [{ ...first!, items: [...pinned, post, ...others] }, ...rest] };
    });

  return (
    <div className="flex flex-col gap-3">
      {member && isClient ? <Composer community={community} onPosted={prepend} /> : null}
      {posts.isPending ? (
        <RowsSkeleton rows={3} height="h-36" />
      ) : posts.isError && posts.items.length === 0 ? (
        <ErrorState compact onRetry={() => void posts.refetch()} />
      ) : posts.items.length === 0 ? (
        <EmptyState compact art="no-communities" title={t('social.communities.noPosts')} body={t('social.communities.noPostsBody')} />
      ) : (
        <ul className="stagger flex flex-col gap-3">
          {posts.items.map((post) => (
            <li key={post.id} className="reveal">
              <PostItem community={community} post={post} onPin={(value) => void pin(post, value)} onDelete={() => setDoomed(post)} onReport={() => report({ type: 'community_post', id: post.id })} />
            </li>
          ))}
        </ul>
      )}
      <LoadMore hasMore={posts.hasNextPage} loading={posts.isFetchingNextPage} onMore={() => void posts.fetchNextPage()} />
      {dialog}
      <ConfirmDialog
        open={doomed !== null}
        onClose={() => setDoomed(null)}
        title={t('social.communities.deletePostTitle')}
        body={t('social.communities.deletePostBody')}
        confirmLabel={t('social.common.delete')}
        danger
        onConfirm={async () => {
          await browserApi().communities.removePost(community.id, doomed!.id);
          client.setQueryData<Cache>(key, (data) => data && { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.filter((x) => x.id !== doomed!.id) })) });
          toast({ tone: 'success', title: t('social.communities.deleted') });
        }}
      />
    </div>
  );
}
