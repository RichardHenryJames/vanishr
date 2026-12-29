import 'server-only';
import { userPath } from '@irl/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getSession } from '@/lib/session/server';
import { BackLink } from '../ui/Layout';
import { PeopleTabs } from './PeopleTabs';

/** A username from the path: rejected early when it cannot be one. */
export async function profileParams(params: Promise<{ username: string }>): Promise<string> {
  const { username } = await params;
  const decoded = decodeURIComponent(username).toLowerCase();
  if (!/^[a-z0-9_.-]{3,36}$/.test(decoded)) notFound();
  return decoded;
}

export const getUserProfile = cache(async (username: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  return load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 }).users.get(username));
});

export async function followListMetadata(params: Promise<{ username: string }>): Promise<Metadata> {
  const username = await profileParams(params);
  return { title: `@${username}`, robots: { index: false, follow: false } };
}

export async function FollowListPage({ params, list }: { params: Promise<{ username: string }>; list: 'followers' | 'following' }) {
  const username = await profileParams(params);
  const result = await getUserProfile(username);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const profile = result.data;
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href={userPath(profile.username)}>{profile.displayName}</BackLink>
      <PageHeader title={profile.displayName} subtitle={`@${profile.username}`} />
      <PeopleTabs userId={profile.id} initialTab={list} self={profile.relationship.isSelf} />
    </div>
  );
}
