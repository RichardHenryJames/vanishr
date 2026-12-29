'use client';

import { userPath, type GoingPlan, type Me, type ReferralInfo } from '@irl/shared';
import { useQuery } from '@tanstack/react-query';
import { Ban, Bookmark, ChevronRight, Copy, Gift, MapPin, MessageCircle, Pencil, Settings, Share2, ShieldCheck, Store, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { GoingPlanCard } from '@/components/cards/PlaceCards';
import { CommunityCard, PlanCard } from '@/components/cards/SocialCards';
import { cityDisplayName, useLocalName, useMeta } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { ApiIcon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Tabs } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { CardsSkeleton } from '../ui/Layout';
import { useShare } from '../ui/share';
import { ProfileCount, ProfileLinks } from './PublicProfileView';

function GoingTab({ going }: { going: GoingPlan[] | null }) {
  const { t } = useI18n();
  const events = useQuery({ queryKey: ['my-events', 'upcoming'], queryFn: () => browserApi().me.events({ when: 'upcoming' }) });
  const nothing = going?.length === 0 && events.data?.items.length === 0;
  return (
    <div className="flex flex-col gap-6">
      {nothing ? (
        <EmptyState compact art="nobody-going" title={t('profile.goingEmpty')} body={t('profile.goingEmptyBody')} action={<LinkButton href="/create?type=going">{t('cards.imGoing')}</LinkButton>} />
      ) : null}
      {going && going.length > 0 ? (
        <section>
          <SectionHeader as="h3" title={t('social.profile.goingPlaces')} seeAllHref="/profile/going" seeAllLabel={t('common.seeAll')} />
          <ul className="stagger grid gap-4 sm:grid-cols-2">
            {going.slice(0, 4).map((g) => (
              <li key={`${g.venue.id}-${g.entry.date}`}>
                <GoingPlanCard plan={g} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {events.isPending ? (
        <CardsSkeleton count={2} />
      ) : events.isError ? (
        <ErrorState compact onRetry={() => void events.refetch()} />
      ) : events.data.items.length > 0 ? (
        <section>
          <SectionHeader as="h3" title={t('social.profile.goingEvents')} seeAllHref="/profile/going?tab=events" seeAllLabel={t('common.seeAll')} />
          <ul className="stagger grid gap-4 sm:grid-cols-2">
            {events.data.items.slice(0, 4).map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SavedTab() {
  const { t } = useI18n();
  const saved = useQuery({ queryKey: ['my-saved', 'preview'], queryFn: () => browserApi().me.saved() });
  if (saved.isPending) return <CardsSkeleton count={2} />;
  if (saved.isError) return <ErrorState compact onRetry={() => void saved.refetch()} />;
  if (saved.data.items.length === 0)
    return <EmptyState compact art="no-events" title={t('social.profile.savedEmpty')} body={t('social.profile.savedEmptyBody')} action={<LinkButton href="/explore">{t('nav.explore')}</LinkButton>} />;
  return (
    <>
      <ul className="stagger grid gap-4 sm:grid-cols-2">
        {saved.data.items.slice(0, 6).map((event) => (
          <li key={event.id}>
            <EventCard event={event} />
          </li>
        ))}
      </ul>
      <LinkButton href="/profile/saved" variant="secondary" className="mt-3" leading={<Bookmark size={18} aria-hidden="true" />}>
        {t('common.seeAll')}
      </LinkButton>
    </>
  );
}

function PlansTab() {
  const { t } = useI18n();
  const { city } = useMeta();
  const plans = useQuery({ queryKey: ['my-plans', 'preview'], queryFn: () => browserApi().me.plans() });
  if (plans.isPending) return <CardsSkeleton count={2} />;
  if (plans.isError) return <ErrorState compact onRetry={() => void plans.refetch()} />;
  if (plans.data.items.length === 0)
    return <EmptyState compact art="no-plans" title={t('social.plans.emptyTitle')} body={t('social.plans.emptyBody')} action={<LinkButton href="/create?type=plan">{t('social.plans.new')}</LinkButton>} />;
  return (
    <>
      <ul className="stagger grid gap-4 sm:grid-cols-2">
        {plans.data.items.slice(0, 4).map((plan) => (
          <li key={plan.id}>
            <PlanCard plan={plan} timezone={city.timezone} />
          </li>
        ))}
      </ul>
      <LinkButton href="/plans" variant="secondary" className="mt-3">
        {t('social.profile.seeAllPlans')}
      </LinkButton>
    </>
  );
}

function CommunitiesTab() {
  const { t } = useI18n();
  const mine = useQuery({ queryKey: ['my-communities'], queryFn: () => browserApi().me.communities() });
  if (mine.isPending) return <CardsSkeleton count={2} />;
  if (mine.isError) return <ErrorState compact onRetry={() => void mine.refetch()} />;
  return (
    <>
      {mine.data.length === 0 ? (
        <EmptyState compact art="no-communities" title={t('social.profile.noCommunities')} />
      ) : (
        <ul className="stagger grid gap-4 sm:grid-cols-2">
          {mine.data.map((community) => (
            <li key={community.id}>
              <CommunityCard community={community} />
            </li>
          ))}
        </ul>
      )}
      <LinkButton href="/communities" variant="secondary" className="mt-3">
        {t('social.profile.findCommunities')}
      </LinkButton>
    </>
  );
}

function RowLink({ href, icon, title, body }: { href: string; icon: ReactNode; title: string; body?: string }) {
  return (
    <Link href={href} className="press flex min-h-16 items-center gap-3 rounded-card bg-raised p-3 shadow-card hover:bg-sunken">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sunken">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-extrabold">{title}</span>
        {body ? <span className="block text-secondary text-fg-2">{body}</span> : null}
      </span>
      <ChevronRight size={18} aria-hidden="true" className="text-fg-3 rtl:rotate-180" />
    </Link>
  );
}

export function OwnProfileView({ initialUser, going, referral }: { initialUser: Me; going: GoingPlan[] | null; referral: ReferralInfo | null }) {
  const { t, tn, locale } = useI18n();
  const { user: live } = useSession();
  const user = live ?? initialUser;
  const { meta, cities, category } = useMeta();
  const localName = useLocalName();
  const { share, copy } = useShare();
  const [tab, setTab] = useState<'going' | 'saved' | 'plans' | 'communities'>('going');
  const requests = useQuery({ queryKey: ['follow-requests'], queryFn: () => browserApi().me.followRequests() });
  const city = cities.find((c) => c.slug === user.citySlug);
  const interests = user.interestIds.map((id) => meta.interests.find((i) => i.id === id)).filter((i) => i !== undefined);
  const pending = requests.data?.length ?? 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col items-center gap-4 rounded-xl bg-raised p-6 text-center shadow-card sm:flex-row sm:items-start sm:text-start">
        <Link href="/profile/edit" className="press group relative shrink-0 rounded-full" aria-label={t('social.profile.edit')}>
          <Avatar user={user} size={96} />
          <span className="absolute -bottom-1 -end-1 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-on-accent ring-2 ring-raised">
            <Pencil size={14} aria-hidden="true" />
          </span>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-headline">{user.displayName}</h1>
          <p className="text-secondary text-fg-2">@{user.username}</p>
          {user.profile.bio ? <p className="mt-2 whitespace-pre-wrap break-words text-body">{user.profile.bio}</p> : null}
          {city ? (
            <p className="mt-1 flex items-center justify-center gap-1 text-secondary font-bold text-fg-2 sm:justify-start">
              <MapPin size={14} aria-hidden="true" />
              {cityDisplayName(city, locale)}
            </p>
          ) : null}
          <div className="mt-2">
            <ProfileLinks website={user.profile.website} instagram={user.profile.instagramHandle} />
          </div>
          <div className="mt-3 flex justify-center gap-4 sm:justify-start">
            <ProfileCount value={user.counts.followers} label={t('social.profile.followers')} href="/profile/followers" />
            <ProfileCount value={user.counts.following} label={t('social.profile.followingTab')} href="/profile/followers?tab=following" />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            <LinkButton href="/profile/edit" variant="secondary" leading={<Pencil size={18} aria-hidden="true" />}>
              {t('social.profile.edit')}
            </LinkButton>
            <Button variant="secondary" onClick={() => void share({ title: user.displayName, text: t('social.profile.shareText', { name: user.displayName }), url: userPath(user.username) })} leading={<Share2 size={18} aria-hidden="true" />}>
              {t('social.profile.share')}
            </Button>
            <LinkButton href="/settings" variant="ghost" leading={<Settings size={18} aria-hidden="true" />}>
              {t('profile.settings')}
            </LinkButton>
          </div>
        </div>
      </header>

      {pending > 0 ? <RowLink href="/profile/followers?tab=requests" icon={<UserPlus size={20} aria-hidden="true" />} title={t('social.profile.requests')} body={String(pending)} /> : null}

      {interests.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {interests.map((i) => (
            <li key={i.id} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-meta font-extrabold">
              {i.categoryId && category(i.categoryId) ? <ApiIcon name={category(i.categoryId)!.icon} size={14} /> : null}
              {localName(i.names)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary text-fg-2">{t('profile.noInterests')}</p>
      )}

      <Tabs
        label={t('social.profile.tabsLabel')}
        value={tab}
        onChange={setTab}
        items={[
          { id: 'going', label: t('social.profile.tabGoing'), panel: <GoingTab going={going} /> },
          { id: 'saved', label: t('social.profile.tabSaved'), panel: <SavedTab /> },
          { id: 'plans', label: t('social.profile.tabPlans'), panel: <PlansTab /> },
          { id: 'communities', label: t('social.profile.tabCommunities'), panel: <CommunitiesTab /> },
        ]}
      />

      {referral ? (
        <section className="flex flex-col gap-3 rounded-xl bg-inverse p-6 text-inverse-fg sm:flex-row sm:items-center">
          <Gift size={28} aria-hidden="true" className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="text-subsection">{t('profile.referral')}</h2>
            <p className="text-secondary opacity-80">
              {t('profile.referralBody', { code: referral.code })}
              {referral.signups > 0 ? ` ${tn('profile.joined', referral.signups)}` : ''}
            </p>
          </div>
          <Button onClick={() => void copy(referral.link)} leading={<Copy size={18} aria-hidden="true" />}>
            {t('profile.copyLink')}
          </Button>
        </section>
      ) : null}

      <div className="flex flex-col gap-3">
        <RowLink href="/inbox" icon={<MessageCircle size={20} aria-hidden="true" />} title={t('social.nav.inbox')} />
        <RowLink
          href="/organizer"
          icon={<Store size={20} aria-hidden="true" />}
          title={user.organizerIds.length > 0 ? t('social.profile.organizerOpen') : t('social.profile.organizerCta')}
          body={user.organizerIds.length > 0 ? undefined : t('social.profile.organizerCtaBody')}
        />
        {user.role !== 'user' ? <RowLink href="/admin" icon={<ShieldCheck size={20} aria-hidden="true" />} title={t('social.nav.admin')} /> : null}
        <RowLink href="/profile/blocked" icon={<Ban size={20} aria-hidden="true" />} title={t('social.profile.blockedTitle')} />
      </div>
    </div>
  );
}
