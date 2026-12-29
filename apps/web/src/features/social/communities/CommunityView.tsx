'use client';

import { communityPath, userPath, type CommunityDetail, type EventCard as EventCardData } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Flag, Globe, Lock, LogOut, Pencil, Share2, ShieldAlert, UserPlus, Users, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { useAuthGate } from '@/components/auth/AuthGate';
import { useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { haptic } from '@/components/motion/haptics';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Sheet } from '@/components/motion/Sheet';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button, IconButton, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { ChatThread } from '../chat/ChatThread';
import { EditCommunityForm } from '../create/CommunityForm';
import { useApiErrorText } from '../lib/errors';
import { usePaged } from '../lib/paged';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Confetti } from '../ui/Confetti';
import { EntityPickerSheet } from '../ui/EntitySearch';
import { BackLink, CardsSkeleton, LoadMore } from '../ui/Layout';
import { Menu, type MenuItem } from '../ui/Menu';
import { PeoplePicker } from '../ui/PeoplePicker';
import { useReport } from '../ui/ReportDialog';
import { useShare } from '../ui/share';
import { CommunityFeed } from './Feed';
import { CommunityMembers } from './Members';

type Tab = 'feed' | 'events' | 'members' | 'chat' | 'about';

function CommunityChat({ community }: { community: CommunityDetail }) {
  const conversation = useQuery({ queryKey: ['community-conversation', community.id], queryFn: () => browserApi().communities.conversation(community.id), staleTime: 5 * 60_000 });
  return (
    <div className="overflow-hidden rounded-xl bg-raised shadow-card">
      {conversation.data ? (
        <ChatThread conversationId={conversation.data.id} title={community.name} canModerate={conversation.data.canModerate} className="h-[min(70dvh,600px)]" />
      ) : conversation.isError ? (
        <ErrorState compact onRetry={() => void conversation.refetch()} />
      ) : (
        <div className="skeleton h-72" />
      )}
    </div>
  );
}

function CommunityEvents({ community }: { community: CommunityDetail }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [picking, setPicking] = useState(false);
  const key = ['community-events', community.id];
  const events = usePaged<EventCardData>({ queryKey: key, fetch: (cursor) => browserApi().communities.events(community.id, cursor), initial: { items: community.upcoming, nextCursor: null } });

  const change = async (action: () => Promise<void>, message: string) => {
    try {
      await action();
      await client.invalidateQueries({ queryKey: key });
      toast({ tone: 'success', title: message });
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {community.canModerate ? (
        <Button variant="secondary" className="self-start" onClick={() => setPicking(true)} leading={<CalendarPlus size={18} aria-hidden="true" />}>
          {t('social.communities.attachEvent')}
        </Button>
      ) : null}
      {events.isPending ? (
        <CardsSkeleton count={3} />
      ) : events.items.length === 0 ? (
        <EmptyState compact art="no-events" title={t('social.communities.noEvents')} body={t('social.communities.noEventsBody')} />
      ) : (
        <ul className="stagger grid gap-4 sm:grid-cols-2">
          {events.items.map((event) => (
            <li key={event.id} className="relative">
              <EventCard event={event} />
              {community.canModerate ? (
                <IconButton label={`${t('social.communities.detachEvent')}: ${event.title}`} variant="glass" className="absolute end-14 top-2 z-20" onClick={() => void change(() => browserApi().communities.detachEvent(community.id, event.id), t('social.communities.detached'))}>
                  <X size={18} aria-hidden="true" />
                </IconButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <LoadMore hasMore={events.hasNextPage} loading={events.isFetchingNextPage} onMore={() => void events.fetchNextPage()} />
      <EntityPickerSheet
        open={picking}
        onClose={() => setPicking(false)}
        title={t('social.search.eventTitle')}
        kinds={['event']}
        citySlug={community.citySlug}
        exclude={events.items.map((e) => e.id)}
        onPick={(picked) => {
          setPicking(false);
          if (picked.type === 'event') void change(() => browserApi().communities.attachEvent(community.id, picked.event.id), t('social.communities.attached'));
        }}
      />
    </div>
  );
}

function About({ community, timezone }: { community: CommunityDetail; timezone: string }) {
  const { t, locale } = useI18n();
  const since = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: timezone, month: 'long', year: 'numeric' }).format(new Date(community.createdAt));
  const people = [...(community.owner ? [{ user: community.owner, role: 'owner' as const }] : []), ...community.moderators.map((user) => ({ user, role: 'moderator' as const }))];
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-raised p-5 shadow-card">
      {community.description ? <p className="whitespace-pre-wrap break-words text-body">{community.description}</p> : null}
      <p className="text-secondary text-fg-2">{t('social.communities.since', { date: since })}</p>
      {community.visibility === 'private' ? <p className="text-secondary text-fg-2">{t('social.communities.privateNote')}</p> : null}
      <ul className="flex flex-wrap gap-2">
        {people.map(({ user, role }) => (
          <li key={user.id}>
            <Link href={userPath(user.username)} className="press flex min-h-11 items-center gap-2 rounded-full bg-sunken pe-4 ps-1.5 text-meta font-extrabold">
              <AvatarStack users={[user]} total={1} size={28} />
              {user.displayName}
              <span className="font-semibold text-fg-2">{role === 'owner' ? t('social.communities.owner') : t('social.communities.moderator')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const REVIEW = {
  pending_review: 'social.communities.statusPending',
  hidden: 'social.communities.statusHidden',
  removed: 'social.communities.statusRemoved',
} as const;

export function CommunityView({ initial }: { initial: CommunityDetail }) {
  const { t, tn, locale } = useI18n();
  const { status } = useSession();
  const { meta, city, category } = useMeta();
  const gate = useAuthGate();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const { share } = useShare();
  const { report, dialog } = useReport();
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [celebrate, setCelebrate] = useState(0);

  const key = ['community', initial.id, status];
  const query = useQuery({ queryKey: key, queryFn: () => browserApi().communities.get(initial.id), initialData: initial, staleTime: 10_000 });
  const community = query.data;
  const me = community.me;
  const active = me?.status === 'active';
  const pending = me?.status === 'pending';
  const [tab, setTab] = useState<Tab>(active ? 'feed' : 'about');
  const where = meta.cities.find((c) => c.slug === community.citySlug);
  const timezone = where?.timezone ?? city.timezone;
  const open = community.visibility === 'public' && community.joinPolicy === 'open';
  const canInvite = active && (open || community.canModerate);
  const reload = () => void query.refetch();

  const join = async () => {
    if (!gate.require(t('auth.reasonGeneric'))) return;
    setBusy(true);
    try {
      const result = await browserApi().communities.join(community.id);
      haptic('success');
      if (result.status === 'active') {
        setCelebrate((n) => n + 1);
        setTab('feed');
        track('community_joined', { entityType: 'community', entityId: community.id });
        toast({ tone: 'success', title: t('social.communities.welcome', { name: community.name }) });
      } else {
        toast({ tone: 'success', title: t('social.communities.requestSent') });
      }
      await query.refetch();
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    await browserApi().communities.leave(community.id);
    setTab('about');
    client.removeQueries({ queryKey: ['community-posts', community.id] });
    await query.refetch();
  };

  const menu: MenuItem[] = [];
  if (community.canEdit) menu.push({ id: 'edit', label: t('social.communities.edit'), icon: Pencil, onSelect: () => setEditing(true) });
  if (active && me?.role !== 'owner') menu.push({ id: 'leave', label: t('social.communities.leave'), icon: LogOut, danger: true, onSelect: () => setLeaving(true) });
  if (me?.role !== 'owner') menu.push({ id: 'report', label: t('social.report.action'), icon: Flag, onSelect: () => report({ type: 'community', id: community.id }) });

  const joinControl =
    me?.status === 'banned' ? (
      <p className="text-body font-extrabold text-danger">{t('social.communities.banned')}</p>
    ) : active ? (
      <span className="inline-flex min-h-12 items-center gap-2 rounded-control bg-sunken px-4 text-button font-bold">
        <Users size={18} aria-hidden="true" />
        {me?.role === 'owner' ? t('social.communities.owner') : me?.role === 'moderator' ? t('social.communities.moderator') : t('social.communities.joined')}
      </span>
    ) : pending ? (
      <Button variant="secondary" size="lg" loading={busy} onClick={() => void leave().catch((e: unknown) => toast({ tone: 'error', title: errorText(e) }))}>
        {t('social.communities.cancelRequest')}
      </Button>
    ) : (
      <Button size="lg" loading={busy} onClick={() => void join()} leading={<UserPlus size={18} aria-hidden="true" />}>
        {community.joinPolicy === 'approval' ? t('social.communities.request') : t('social.communities.join')}
      </Button>
    );

  const guestNote = (
    <EmptyState compact art={status === 'authenticated' ? 'no-communities' : 'sign-in-required'} title={pending ? t('social.communities.pendingNote') : t('social.communities.joinToSee')} />
  );

  const items: { id: Tab; label: string; panel: React.ReactNode }[] = [
    { id: 'feed', label: t('social.communities.feed'), panel: active ? <CommunityFeed community={community} /> : guestNote },
    { id: 'events', label: t('social.communities.events'), panel: <CommunityEvents community={community} /> },
    { id: 'members', label: t('social.communities.membersTab'), panel: active || community.canModerate ? <CommunityMembers community={community} onChanged={reload} /> : guestNote },
    ...(active ? [{ id: 'chat' as const, label: t('social.communities.chat'), panel: <CommunityChat community={community} /> }] : []),
    { id: 'about', label: t('social.communities.about'), panel: <About community={community} timezone={timezone} /> },
  ];
  const current = items.some((i) => i.id === tab) ? tab : 'about';
  const cat = community.category ? category(community.category.id) : undefined;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      {celebrate > 0 ? <Confetti key={celebrate} count={60} /> : null}
      <BackLink href="/communities">{t('social.communities.title')}</BackLink>
      {community.status && community.status !== 'active' ? (
        <p role="status" className="flex items-center gap-2 rounded-card bg-violet-soft p-4 text-body font-extrabold">
          <ShieldAlert size={20} aria-hidden="true" className="shrink-0 text-violet" />
          {t(REVIEW[community.status])}
        </p>
      ) : null}
      <header className="overflow-hidden rounded-xl bg-raised shadow-card">
        <Img
          image={community.cover}
          sizes="(min-width: 768px) 768px, 100vw"
          ratio={21 / 9}
          priority
          fallback={<PlaceArt seed={community.id} icon={community.category?.icon} color={community.category?.color} className="absolute inset-0" />}
        />
        <div className="flex flex-col gap-3 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap gap-1.5">
                {community.category ? (
                  <Badge icon={<ApiIcon name={community.category.icon} size={12} />}>{cat ? cat.names[locale] || cat.names.en : community.category.name}</Badge>
                ) : null}
                <Badge icon={community.visibility === 'private' ? <Lock size={11} aria-hidden="true" /> : <Globe size={11} aria-hidden="true" />}>
                  {community.visibility === 'private' ? t('social.communityForm.private') : t('social.communityForm.public')}
                </Badge>
                {community.confidence === 'demo' ? <StatusBadge kind="sample" /> : null}
              </div>
              <h1 className="text-headline md:text-display">{community.name}</h1>
            </div>
            <Menu items={menu} label={t('social.common.moreOptions')} />
          </div>
          <p className="flex flex-wrap items-center gap-2 text-secondary font-bold text-fg-2">
            <AvatarStack users={community.memberSample} total={community.memberCount} max={4} size={28} />
            {tn('cards.members', community.memberCount)}
            {where ? <span>· {locale === 'hi' && where.nameLocal && /[\u0900-\u097F]/.test(where.nameLocal) ? where.nameLocal : where.name}</span> : null}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {joinControl}
            {canInvite ? (
              <Button variant="secondary" onClick={() => setInviting(true)} leading={<UserPlus size={18} aria-hidden="true" />}>
                {t('social.communities.invite')}
              </Button>
            ) : null}
            {community.visibility === 'public' ? (
              <Button variant="ghost" onClick={() => void share({ title: community.name, text: t('social.communities.shareText', { name: community.name }), url: communityPath(community.citySlug, community.slug) })} leading={<Share2 size={18} aria-hidden="true" />}>
                {t('common.share')}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <Tabs label={t('social.communities.tabsLabel')} items={items} value={current} onChange={setTab} />

      {!active && community.upcoming.length === 0 && current === 'about' && status !== 'authenticated' ? (
        <LinkButton href="/communities" variant="ghost">
          {t('social.profile.findCommunities')}
        </LinkButton>
      ) : null}

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('social.communities.leaveTitle', { name: community.name })}
        body={t('social.communities.leaveBody')}
        confirmLabel={t('social.communities.leave')}
        danger
        onConfirm={leave}
      />
      {editing ? (
        <Sheet open onClose={() => setEditing(false)} title={t('social.communities.edit')} snapPoints={[0.92]}>
          <EditCommunityForm
            community={community}
            cityId={where?.id ?? city.id}
            onSaved={(saved) => {
              client.setQueryData(key, saved);
              setEditing(false);
            }}
          />
        </Sheet>
      ) : null}
      <PeoplePicker
        open={inviting}
        onClose={() => setInviting(false)}
        exclude={[...community.memberSample.map((u) => u.id), ...community.moderators.map((u) => u.id)]}
        withNote
        invite={(ids, message) => browserApi().communities.invite(community.id, ids, message)}
      />
      {dialog}
    </div>
  );
}
