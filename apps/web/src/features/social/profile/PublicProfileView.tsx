'use client';

import { userPath, type FollowState, type UserProfile } from '@irl/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, AtSign, Flag, Globe, Lock, MapPin, MessageCircle, Pencil, Share2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { CommunityCard } from '@/components/cards/SocialCards';
import { useAuthGate } from '@/components/auth/AuthGate';
import { useLocalName } from '@/components/providers/MetaProvider';
import { useSession } from '@/components/providers/SessionProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { safeExternalUrl } from '@/lib/seo';
import { useApiErrorText } from '../lib/errors';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Menu } from '../ui/Menu';
import { useReport } from '../ui/ReportDialog';
import { useShare } from '../ui/share';
import { FollowButton } from './FollowButton';

export function ProfileCount({ value, label, href }: { value: number; label: string; href?: string }) {
  const inner = (
    <>
      <span className="block text-section tabular">{value}</span>
      <span className="block text-caption font-bold text-fg-2">{label}</span>
    </>
  );
  return href ? (
    <Link href={href} className="press min-h-11 rounded-control px-2 py-1 text-center hover:bg-sunken">
      {inner}
    </Link>
  ) : (
    <div className="px-2 py-1 text-center">{inner}</div>
  );
}

export function ProfileLinks({ website, instagram }: { website: string | null; instagram: string | null }) {
  const { t } = useI18n();
  const url = safeExternalUrl(website);
  if (!url && !instagram) return null;
  const chip = 'press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-sunken px-3 text-meta font-extrabold hover:bg-accent-soft';
  return (
    <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={chip}>
          <Globe size={14} aria-hidden="true" />
          {new URL(url).hostname.replace(/^www\./, '')}
        </a>
      ) : null}
      {instagram ? (
        <a href={`https://www.instagram.com/${encodeURIComponent(instagram)}/`} target="_blank" rel="noopener noreferrer nofollow" className={chip}>
          <AtSign size={14} aria-hidden="true" />
          {t('social.profile.instagram', { handle: instagram })}
        </a>
      ) : null}
    </div>
  );
}

function ProfileSection({ title, empty, children, count }: { title: string; empty: string; children: ReactNode; count: number }) {
  return (
    <section>
      <SectionHeader title={title} />
      {count === 0 ? <p className="text-secondary text-fg-2">{empty}</p> : children}
    </section>
  );
}

export function PublicProfileView({ initial }: { initial: UserProfile }) {
  const { t, locale } = useI18n();
  const { status } = useSession();
  const localName = useLocalName();
  const gate = useAuthGate();
  const router = useRouter();
  const toast = useToast();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const { share } = useShare();
  const { report, dialog } = useReport();
  const [blocked, setBlocked] = useState(initial.relationship.blocked);
  const [blocking, setBlocking] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [followState, setFollowState] = useState<FollowState>(initial.relationship.following);

  const key = ['user', initial.id, status];
  const query = useQuery({ queryKey: key, queryFn: () => browserApi().users.get(initial.id), initialData: initial, enabled: !blocked, staleTime: 15_000 });
  const profile = query.data;
  const { relationship } = profile;
  const self = relationship.isSelf;
  const delta = (followState === 'accepted' ? 1 : 0) - (relationship.following === 'accepted' ? 1 : 0);
  const followers = Math.max(0, profile.counts.followers + delta);
  const name = profile.displayName;

  const message = async () => {
    if (!gate.require(t('auth.reasonGeneric'))) return;
    setMessaging(true);
    try {
      const conversation = await browserApi().conversations.startDm(profile.id);
      router.push(`/inbox/${conversation.id}`);
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
      setMessaging(false);
    }
  };

  const unblock = async () => {
    try {
      await browserApi().users.unblock(profile.id);
      setBlocked(false);
      toast({ tone: 'success', title: t('social.profile.unblocked') });
      await query.refetch();
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    }
  };

  if (blocked) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl bg-raised p-8 text-center shadow-card">
        <Avatar user={profile} size={72} />
        <h1 className="text-subsection">{t('social.profile.blocked', { name })}</h1>
        <p className="text-secondary text-fg-2">{t('social.profile.blockBody')}</p>
        <Button variant="secondary" onClick={() => void unblock()}>
          {t('social.profile.unblock')}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <header className="relative flex flex-col items-center gap-4 rounded-xl bg-raised p-6 text-center shadow-card sm:flex-row sm:items-start sm:text-start">
        <Avatar user={profile} size={96} />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-headline">{name}</h1>
          <p className="text-secondary text-fg-2">
            @{profile.username}
            {relationship.followedBy ? (
              <Badge className="ms-2 align-middle">{t('social.profile.followsYou')}</Badge>
            ) : null}
          </p>
          {profile.bio ? <p className="mt-2 whitespace-pre-wrap break-words text-body">{profile.bio}</p> : null}
          {profile.city ? (
            <p className="mt-1 flex items-center justify-center gap-1 text-secondary font-bold text-fg-2 sm:justify-start">
              <MapPin size={14} aria-hidden="true" />
              {profile.city.name}
            </p>
          ) : null}
          <div className="mt-3">
            <ProfileLinks website={profile.website} instagram={profile.instagramHandle} />
          </div>
          <div className="mt-3 flex justify-center gap-4 sm:justify-start">
            <ProfileCount value={followers} label={t('social.profile.followers')} href={profile.restricted ? undefined : `${userPath(profile.username)}/followers`} />
            <ProfileCount value={profile.counts.following} label={t('social.profile.followingTab')} href={profile.restricted ? undefined : `${userPath(profile.username)}/following`} />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            {self ? (
              <>
                <LinkButton href="/profile/edit" leading={<Pencil size={18} aria-hidden="true" />}>
                  {t('social.profile.edit')}
                </LinkButton>
                <Button variant="secondary" onClick={() => void share({ title: name, text: t('social.profile.shareText', { name }), url: userPath(profile.username) })} leading={<Share2 size={18} aria-hidden="true" />}>
                  {t('social.profile.share')}
                </Button>
              </>
            ) : (
              <>
                <FollowButton
                  key={relationship.following}
                  userId={profile.id}
                  name={name}
                  initial={followState}
                  followsYou={relationship.followedBy}
                  needsApproval={profile.restricted}
                  onChange={(next) => {
                    setFollowState(next);
                    if (next === 'accepted') void client.invalidateQueries({ queryKey: ['user', initial.id] });
                  }}
                />
                <Button variant="secondary" loading={messaging} onClick={() => void message()} leading={<MessageCircle size={18} aria-hidden="true" />}>
                  {t('social.profile.message')}
                </Button>
              </>
            )}
          </div>
        </div>
        {!self ? (
          <div className="absolute end-2 top-2">
            <Menu
              label={t('social.common.moreOptions')}
              items={[
                { id: 'share', label: t('social.profile.share'), icon: Share2, onSelect: () => void share({ title: name, text: t('social.profile.shareText', { name }), url: userPath(profile.username) }) },
                { id: 'report', label: t('social.report.action'), icon: Flag, onSelect: () => report({ type: 'user', id: profile.id }) },
                {
                  id: 'block',
                  label: t('social.profile.block'),
                  icon: Ban,
                  danger: true,
                  onSelect: () => {
                    if (gate.require(t('auth.reasonGeneric'))) setBlocking(true);
                  },
                },
              ]}
            />
          </div>
        ) : null}
      </header>

      {profile.interests.length > 0 ? (
        <ul className="flex flex-wrap justify-center gap-2 sm:justify-start">
          {profile.interests.map((interest) => (
            <li key={interest.id} className="rounded-full bg-sunken px-3 py-1.5 text-meta font-extrabold">
              {localName(interest.names) || interest.names[locale]}
            </li>
          ))}
        </ul>
      ) : null}

      {profile.restricted ? (
        <div className="flex flex-col items-center gap-2 rounded-xl bg-surface p-8 text-center shadow-card">
          <Lock size={28} aria-hidden="true" />
          <h2 className="text-subsection">{t('social.profile.restrictedTitle')}</h2>
          <p className="text-secondary text-fg-2">{t('social.profile.restrictedBody', { name })}</p>
        </div>
      ) : (
        <>
          <ProfileSection title={t('social.profile.upcoming')} empty={t('social.profile.nothingUpcoming')} count={profile.upcoming.length}>
            <ul className="stagger grid gap-4 sm:grid-cols-2">
              {profile.upcoming.map((event) => (
                <li key={event.id}>
                  <EventCard event={event} />
                </li>
              ))}
            </ul>
          </ProfileSection>
          {profile.attended ? (
            <ProfileSection title={t('social.profile.attended')} empty={t('social.profile.nothingAttended')} count={profile.attended.length}>
              <ul className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
                {profile.attended.map((event) => (
                  <li key={event.id}>
                    <EventCard event={event} variant="compact" />
                  </li>
                ))}
              </ul>
            </ProfileSection>
          ) : null}
          <ProfileSection title={t('social.profile.communities')} empty={t('social.profile.noCommunities')} count={profile.communities.length}>
            <ul className="stagger grid gap-4 sm:grid-cols-2">
              {profile.communities.map((community) => (
                <li key={community.id}>
                  <CommunityCard community={community} />
                </li>
              ))}
            </ul>
          </ProfileSection>
          {profile.upcoming.length === 0 && profile.communities.length === 0 && self ? (
            <EmptyState compact art="no-events" title={t('social.profile.nothingUpcoming')} action={<LinkButton href="/explore">{t('nav.explore')}</LinkButton>} />
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={blocking}
        onClose={() => setBlocking(false)}
        title={t('social.profile.blockTitle', { name })}
        body={t('social.profile.blockBody')}
        confirmLabel={t('social.profile.block')}
        danger
        onConfirm={async () => {
          await browserApi().users.block(profile.id);
          setBlocked(true);
          client.removeQueries({ queryKey: ['conversations'] });
        }}
      />
      {dialog}
    </div>
  );
}
