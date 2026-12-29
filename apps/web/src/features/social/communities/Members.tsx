'use client';

import type { CommunityDetail, CommunityMember, Page } from '@irl/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, Crown, Flag, RotateCcw, Shield, ShieldOff, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { UserRow } from '@/components/cards/SocialCards';
import { useSession } from '@/components/providers/SessionProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useApiErrorText } from '../lib/errors';
import { usePaged } from '../lib/paged';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LoadMore, RowsSkeleton } from '../ui/Layout';
import { Menu, type MenuItem } from '../ui/Menu';
import { useReport } from '../ui/ReportDialog';

type Change = { role?: 'moderator' | 'member' | 'owner'; status?: 'active' | 'banned' | 'removed' };
type Pending = { member: CommunityMember; change: Change; title: string; body: string };

/** Members, join requests and removed people, with the moderation actions the viewer's role allows. */
export function CommunityMembers({ community, onChanged }: { community: CommunityDetail; onChanged: () => void }) {
  const { t } = useI18n();
  const { user } = useSession();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const { report, dialog } = useReport();
  const [confirm, setConfirm] = useState<Pending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const moderate = community.canModerate;
  const owner = community.me?.role === 'owner';

  const key = (status: string) => ['community-members', community.id, status];
  const members = usePaged({ queryKey: key('active'), fetch: (cursor) => browserApi().communities.members(community.id, { cursor }) });
  const requests = usePaged({ queryKey: key('pending'), fetch: (cursor) => browserApi().communities.members(community.id, { status: 'pending', cursor }), enabled: moderate });
  const banned = usePaged<CommunityMember>({
    queryKey: key('banned'),
    fetch: (cursor) => browserApi().request<Page<CommunityMember>>('GET', `/v1/communities/${community.id}/members`, { query: { status: 'banned', cursor } }),
    enabled: moderate,
  });

  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['community-members', community.id] });
    onChanged();
  };

  const apply = async (member: CommunityMember, change: Change) => {
    if (change.status === 'removed') await browserApi().communities.removeMember(community.id, member.user.id);
    else await browserApi().communities.setMember(community.id, member.user.id, change);
    toast({ tone: 'success', title: t('social.communities.updated') });
    await refresh();
  };

  const quick = async (member: CommunityMember, change: Change) => {
    setBusy(member.user.id);
    try {
      await apply(member, change);
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(null);
    }
  };

  const actions = (member: CommunityMember): MenuItem[] => {
    const items: MenuItem[] = [];
    const name = member.user.displayName;
    if (member.user.id === user?.id) return items;
    if (moderate && member.role !== 'owner') {
      if (owner && member.role === 'member') items.push({ id: 'promote', label: t('social.communities.makeModerator'), icon: Shield, onSelect: () => void quick(member, { role: 'moderator' }) });
      if (owner && member.role === 'moderator') items.push({ id: 'demote', label: t('social.communities.removeModerator'), icon: ShieldOff, onSelect: () => void quick(member, { role: 'member' }) });
      if (owner)
        items.push({
          id: 'transfer',
          label: t('social.communities.transfer'),
          icon: Crown,
          onSelect: () => setConfirm({ member, change: { role: 'owner' }, title: t('social.communities.transferTitle', { name }), body: t('social.communities.transferBody') }),
        });
      if (owner || member.role === 'member') {
        items.push({
          id: 'remove',
          label: t('social.communities.removeMember'),
          icon: UserMinus,
          onSelect: () => setConfirm({ member, change: { status: 'removed' }, title: t('social.communities.removeTitle', { name }), body: t('social.communities.removeBody') }),
        });
        items.push({
          id: 'ban',
          label: t('social.communities.ban'),
          icon: Ban,
          danger: true,
          onSelect: () => setConfirm({ member, change: { status: 'banned' }, title: t('social.communities.banTitle', { name }), body: t('social.communities.banBody') }),
        });
      }
    }
    items.push({ id: 'report', label: t('social.report.action'), icon: Flag, onSelect: () => report({ type: 'user', id: member.user.id }) });
    return items;
  };

  const roleBadge = (member: CommunityMember) =>
    member.role === 'owner' ? <Badge tone="accent">{t('social.communities.owner')}</Badge> : member.role === 'moderator' ? <Badge tone="violet">{t('social.communities.moderator')}</Badge> : null;

  return (
    <div className="flex flex-col gap-6">
      {moderate ? (
        <section>
          <SectionHeader title={t('social.communities.requests')} />
          {requests.isPending ? (
            <RowsSkeleton rows={1} height="h-16" />
          ) : requests.items.length === 0 ? (
            <p className="text-secondary text-fg-2">{t('social.communities.noRequests')}</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl bg-raised px-3 shadow-card">
              {requests.items.map((member) => (
                <li key={member.user.id} className="reveal">
                  <UserRow
                    user={member.user}
                    action={
                      <span className="flex gap-2">
                        <Button size="sm" loading={busy === member.user.id} onClick={() => void quick(member, { status: 'active' })}>
                          {t('social.communities.approve')}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy === member.user.id}
                          onClick={() =>
                            setConfirm({ member, change: { status: 'removed' }, title: t('social.communities.declineTitle', { name: member.user.displayName }), body: t('social.communities.declineBody') })
                          }
                        >
                          {t('social.communities.decline')}
                        </Button>
                      </span>
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          <LoadMore hasMore={requests.hasNextPage} loading={requests.isFetchingNextPage} onMore={() => void requests.fetchNextPage()} />
        </section>
      ) : null}

      <section>
        <SectionHeader title={t('social.communities.membersTab')} />
        {members.isPending ? (
          <RowsSkeleton height="h-16" />
        ) : members.isError && members.items.length === 0 ? (
          <ErrorState compact onRetry={() => void members.refetch()} />
        ) : members.items.length === 0 ? (
          <EmptyState compact title={t('social.communities.noPosts')} />
        ) : (
          <ul className="divide-y divide-line rounded-xl bg-raised px-3 shadow-card">
            {members.items.map((member) => (
              <li key={member.user.id}>
                <UserRow
                  user={member.user}
                  action={
                    <span className="flex items-center gap-1">
                      {roleBadge(member)}
                      <Menu items={actions(member)} label={t('social.common.moreOptions')} />
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        )}
        <LoadMore hasMore={members.hasNextPage} loading={members.isFetchingNextPage} onMore={() => void members.fetchNextPage()} />
      </section>

      {moderate && banned.items.length > 0 ? (
        <section>
          <SectionHeader title={t('social.communities.removedPeople')} />
          <ul className="divide-y divide-line rounded-xl bg-raised px-3 shadow-card">
            {banned.items.map((member) => (
              <li key={member.user.id}>
                <UserRow
                  user={member.user}
                  action={
                    <Button size="sm" variant="secondary" loading={busy === member.user.id} onClick={() => void quick(member, { status: 'active' })} leading={<RotateCcw size={14} aria-hidden="true" />}>
                      {t('social.communities.unban')}
                    </Button>
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {dialog}
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirmLabel={t('social.common.confirm')}
        danger={confirm?.change.status === 'banned'}
        onConfirm={() => apply(confirm!.member, confirm!.change)}
      />
    </div>
  );
}
