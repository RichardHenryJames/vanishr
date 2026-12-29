import type { Metadata } from 'next';
import { communityPath } from '@irl/shared';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { CommunityView } from '@/features/social/communities/CommunityView';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { isCitySlug } from '@/lib/cookies';
import { serverEnv } from '@/lib/env';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';

type Params = Promise<{ city: string; slug: string }>;

const getCommunity = cache(async (city: string, slug: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  return load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 }).communities.bySlug(city, slug));
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city, slug } = await params;
  const result = isCitySlug(city) ? await getCommunity(city, slug) : null;
  if (!result?.ok) return { robots: { index: false, follow: false } };
  const community = result.data;
  const path = communityPath(community.citySlug, community.slug);
  const description = community.description?.slice(0, 160) ?? undefined;
  const hidden = community.visibility === 'private' || community.confidence === 'demo';
  return {
    title: community.name,
    description,
    alternates: { canonical: path },
    robots: hidden ? { index: false, follow: true } : undefined,
    openGraph: { title: community.name, description, url: path, images: community.cover ? [{ url: community.cover.urls.lg, alt: community.name }] : undefined },
  };
}

export default async function CommunityPage({ params }: { params: Params }) {
  const { city, slug } = await params;
  if (!isCitySlug(city)) notFound();
  const [result, { t }] = await Promise.all([getCommunity(city, slug), getI18n()]);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const community = result.data;
  const site = serverEnv().siteUrl;
  return (
    <>
      {community.visibility === 'public' && community.confidence !== 'demo' ? (
        <JsonLd
          data={[
            breadcrumbLd(site, [
              { name: t('app.name'), path: '/' },
              { name: t('social.communities.title'), path: '/communities' },
              { name: community.name, path: communityPath(community.citySlug, community.slug) },
            ]),
          ]}
        />
      ) : null}
      <CommunityView key={community.id} initial={community} />
    </>
  );
}
