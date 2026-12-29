'use client';

import type { EventCard as EventCardData, GoingPlan, Page, UserSummary } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { GoingPlanCard } from '@/components/cards/PlaceCards';
import { UserRow } from '@/components/cards/SocialCards';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { useApiErrorText } from '../lib/errors';
import { usePaged } from '../lib/paged';
import { CardsSkeleton, LoadMore, RowsSkeleton } from '../ui/Layout';

export function SavedList({ initial }: { initial: Page<EventCardData> | null }) {
  const { t } = useI18n();
  const saved = usePaged({ queryKey: ['my-saved'], fetch: (cursor) => browserApi().me.saved(cursor), initial });
  if (saved.isPending) return <CardsSkeleton />;
  if (saved.isError && saved.items.length === 0) return <ErrorState compact onRetry={() => void saved.refetch()} />;
  if (saved.items.length === 0)
    return <EmptyState art="no-events" title={t('social.profile.savedEmpty')} body={t('social.profile.savedEmptyBody')} action={<LinkButton href="/explore">{t('nav.explore')}</LinkButton>} />;
  return (
    <>
      <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {saved.items.map((event) => (
          <li key={event.id}>
            <EventCard event={event} />
          </li>
        ))}
      </ul>
      <LoadMore hasMore={saved.hasNextPage} loading={saved.isFetchingNextPage} onMore={() => void saved.fetchNextPage()} />
    </>
  );
}

function PlacesList({ when }: { when: 'upcoming' | 'past' }) {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState<string | null>(null);
  const going = usePaged({ queryKey: ['my-going', when], fetch: (cursor) => browserApi().me.going({ when, cursor }) });
  if (going.isPending) return <CardsSkeleton />;
  if (going.isError && going.items.length === 0) return <ErrorState compact onRetry={() => void going.refetch()} />;
  if (going.items.length === 0)
    return when === 'upcoming' ? (
      <EmptyState art="nobody-going" title={t('profile.goingEmpty')} body={t('profile.goingEmptyBody')} action={<LinkButton href="/create?type=going">{t('cards.imGoing')}</LinkButton>} />
    ) : (
      <EmptyState art="nobody-going" title={t('social.profile.noPastPlaces')} />
    );

  const clear = async (plan: GoingPlan) => {
    const id = `${plan.venue.id}-${plan.entry.date}`;
    setBusy(id);
    try {
      await browserApi().venues.clearGoing(plan.venue.id, plan.entry.date);
      track('going_cleared', { entityType: 'venue', entityId: plan.venue.id, surface: 'profile' });
      await client.invalidateQueries({ queryKey: ['my-going'] });
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {going.items.map((plan) => (
          <li key={`${plan.venue.id}-${plan.entry.date}`} className="flex flex-col gap-2">
            <GoingPlanCard plan={plan} className="flex-1" />
            {when === 'upcoming' ? (
              <Button variant="ghost" size="sm" loading={busy === `${plan.venue.id}-${plan.entry.date}`} onClick={() => void clear(plan)}>
                {t('going.clear')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <LoadMore hasMore={going.hasNextPage} loading={going.isFetchingNextPage} onMore={() => void going.fetchNextPage()} />
    </>
  );
}

function EventsList({ when }: { when: 'upcoming' | 'past' }) {
  const { t } = useI18n();
  const events = usePaged({ queryKey: ['my-events', when, 'all'], fetch: (cursor) => browserApi().me.events({ when, cursor }) });
  if (events.isPending) return <CardsSkeleton />;
  if (events.isError && events.items.length === 0) return <ErrorState compact onRetry={() => void events.refetch()} />;
  if (events.items.length === 0)
    return <EmptyState art="no-events" title={t('social.profile.noGoingEvents')} body={t('social.profile.noGoingEventsBody')} action={<LinkButton href="/explore">{t('nav.explore')}</LinkButton>} />;
  return (
    <>
      <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {events.items.map((event) => (
          <li key={event.id}>
            <EventCard event={event} />
          </li>
        ))}
      </ul>
      <LoadMore hasMore={events.hasNextPage} loading={events.isFetchingNextPage} onMore={() => void events.fetchNextPage()} />
    </>
  );
}

export function GoingList({ initialKind }: { initialKind: 'places' | 'events' }) {
  const { t } = useI18n();
  const [kind, setKind] = useState(initialKind);
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Segmented
          label={t('social.profile.tabsLabel')}
          value={kind}
          onChange={setKind}
          items={[
            { id: 'places', label: t('social.profile.goingPlaces') },
            { id: 'events', label: t('social.profile.goingEvents') },
          ]}
        />
        <Segmented
          label={t('social.plans.listLabel')}
          value={when}
          onChange={setWhen}
          items={[
            { id: 'upcoming', label: t('social.profile.upcomingTab') },
            { id: 'past', label: t('social.profile.pastTab') },
          ]}
        />
      </div>
      <div key={`${kind}-${when}`} className="fade-in">
        {kind === 'places' ? <PlacesList when={when} /> : <EventsList when={when} />}
      </div>
    </div>
  );
}

export function BlockedList() {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState<string | null>(null);
  const blocks = useQuery({ queryKey: ['blocks'], queryFn: () => browserApi().me.blocks() });
  if (blocks.isPending) return <RowsSkeleton height="h-16" />;
  if (blocks.isError) return <ErrorState compact onRetry={() => void blocks.refetch()} />;
  if (blocks.data.length === 0) return <EmptyState art="nobody-going" title={t('social.profile.blockedEmpty')} />;
  const unblock = async (user: UserSummary) => {
    setBusy(user.id);
    try {
      await browserApi().users.unblock(user.id);
      client.setQueryData<UserSummary[]>(['blocks'], (list) => list?.filter((u) => u.id !== user.id));
      toast({ tone: 'success', title: t('social.profile.unblocked') });
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className="divide-y divide-line rounded-xl bg-raised px-3 shadow-card">
      {blocks.data.map((user) => (
        <li key={user.id}>
          <UserRow
            user={user}
            action={
              <Button size="sm" variant="secondary" loading={busy === user.id} onClick={() => void unblock(user)}>
                {t('social.profile.unblock')}
              </Button>
            }
          />
        </li>
      ))}
    </ul>
  );
}
