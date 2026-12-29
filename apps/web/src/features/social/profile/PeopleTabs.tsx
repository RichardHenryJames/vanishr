'use client';

import type { UserSummary } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { UserRow } from '@/components/cards/SocialCards';
import { haptic } from '@/components/motion/haptics';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useApiErrorText } from '../lib/errors';
import { usePaged } from '../lib/paged';
import { LoadMore, RowsSkeleton } from '../ui/Layout';
import { FollowButton } from './FollowButton';

export type PeopleTab = 'followers' | 'following' | 'requests';

const box = 'divide-y divide-line rounded-xl bg-raised px-3 shadow-card';

export function FollowRequests() {
  const { t } = useI18n();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const requests = useQuery({ queryKey: ['follow-requests'], queryFn: () => browserApi().me.followRequests() });
  const [busy, setBusy] = useState<string | null>(null);

  const answer = async (person: UserSummary, accept: boolean) => {
    setBusy(person.id);
    try {
      await browserApi().me.answerFollowRequest(person.id, accept);
      if (accept) {
        haptic('success');
        toast({ tone: 'success', title: t('social.profile.accepted', { name: person.displayName }) });
      }
      client.setQueryData<UserSummary[]>(['follow-requests'], (list) => list?.filter((p) => p.id !== person.id));
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(null);
    }
  };

  if (requests.isPending) return <RowsSkeleton height="h-16" />;
  if (requests.isError) return <ErrorState compact onRetry={() => void requests.refetch()} />;
  if (requests.data.length === 0) return <EmptyState compact art="no-activity" title={t('social.activity.noRequests')} body={t('social.activity.noRequestsBody')} />;
  return (
    <ul className={box}>
      {requests.data.map((person) => (
        <li key={person.id} className="reveal">
          <UserRow
            user={person}
            subtitle={t('social.activity.wantsToFollow')}
            action={
              <span className="flex gap-2">
                <Button size="sm" loading={busy === person.id} onClick={() => void answer(person, true)}>
                  {t('social.profile.accept')}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy === person.id} onClick={() => void answer(person, false)}>
                  {t('social.profile.decline')}
                </Button>
              </span>
            }
          />
        </li>
      ))}
    </ul>
  );
}

function People({ userId, list, self }: { userId: string; list: 'followers' | 'following'; self: boolean }) {
  const { t } = useI18n();
  const people = usePaged({
    queryKey: ['people', userId, list],
    fetch: (cursor) => (list === 'followers' ? browserApi().users.followers(userId, cursor) : browserApi().users.following(userId, cursor)),
  });
  if (people.isPending) return <RowsSkeleton height="h-16" />;
  if (people.isError && people.items.length === 0) return <ErrorState compact onRetry={() => void people.refetch()} />;
  if (people.items.length === 0)
    return <EmptyState compact art="nobody-going" title={self ? (list === 'followers' ? t('social.profile.noFollowers') : t('social.profile.noFollowing')) : t('social.profile.privateList')} />;
  return (
    <>
      <ul className={`stagger ${box}`}>
        {people.items.map((person) => (
          <li key={person.id}>
            <UserRow user={person} action={self && list === 'following' ? <FollowButton userId={person.id} name={person.displayName} initial="accepted" size="sm" /> : undefined} />
          </li>
        ))}
      </ul>
      <LoadMore hasMore={people.hasNextPage} loading={people.isFetchingNextPage} onMore={() => void people.fetchNextPage()} />
    </>
  );
}

export function PeopleTabs({ userId, initialTab, self }: { userId: string; initialTab: PeopleTab; self: boolean }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<PeopleTab>(initialTab);
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label={t('social.profile.peopleLabel')}
        value={tab}
        onChange={(next) => {
          setTab(next);
          const url = new URL(location.href);
          if (url.pathname.endsWith('/followers') || url.pathname.endsWith('/following')) {
            if (self && url.pathname.startsWith('/profile')) url.searchParams.set('tab', next);
            else url.pathname = url.pathname.replace(/(followers|following)$/, next === 'requests' ? 'followers' : next);
            history.replaceState(null, '', url);
          }
        }}
        className="self-start"
        items={[
          { id: 'followers', label: t('social.profile.followers') },
          { id: 'following', label: t('social.profile.followingTab') },
          ...(self ? [{ id: 'requests' as const, label: t('social.profile.requests') }] : []),
        ]}
      />
      <div key={tab} className="fade-in">
        {tab === 'requests' ? <FollowRequests /> : <People userId={userId} list={tab} self={self} />}
      </div>
    </div>
  );
}
