import type { Metadata } from 'next';
import { userPath } from '@irl/shared';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { PublicProfileView } from '@/features/social/profile/PublicProfileView';
import { getUserProfile, profileParams } from '@/features/social/profile/server';

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const username = await profileParams(params);
  const result = await getUserProfile(username);
  if (!result.ok) return { robots: { index: false, follow: false } };
  const profile = result.data;
  return {
    title: `${profile.displayName} (@${profile.username})`,
    description: profile.bio ?? undefined,
    alternates: { canonical: userPath(profile.username) },
    // Personal pages are for people, not search engines.
    robots: { index: false, follow: true },
    openGraph: { title: profile.displayName, description: profile.bio ?? undefined, images: profile.avatar ? [{ url: profile.avatar.urls.md }] : undefined },
  };
}

export default async function UserPage({ params }: { params: Promise<{ username: string }> }) {
  const username = await profileParams(params);
  const result = await getUserProfile(username);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  return <PublicProfileView key={result.data.id} initial={result.data} />;
}
