import type { Metadata } from 'next';
import { organizerPath } from '@irl/shared';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { OrganizerPublic } from '@/features/social/organizer/OrganizerPublic';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import { breadcrumbLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';

type Params = Promise<{ slug: string }>;

const getOrganizer = cache(async (slug: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  return load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 }).organizers.bySlug(slug));
});

const clean = (slug: string) => decodeURIComponent(slug).toLowerCase();

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const slug = clean((await params).slug);
  const result = await getOrganizer(slug);
  if (!result.ok) return { robots: { index: false, follow: false } };
  const organizer = result.data;
  const description = organizer.description?.slice(0, 160) ?? undefined;
  return {
    title: organizer.name,
    description,
    alternates: { canonical: organizerPath(organizer.slug) },
    openGraph: { title: organizer.name, description, images: organizer.logo ? [{ url: organizer.logo.urls.md }] : undefined },
  };
}

export default async function OrganizerPage({ params }: { params: Params }) {
  const slug = clean((await params).slug);
  const [result, { t }] = await Promise.all([getOrganizer(slug), getI18n()]);
  if (!result.ok) {
    if (result.notFound) notFound();
    return <ErrorState offline={result.unavailable} action={<RetryButton />} />;
  }
  const organizer = result.data;
  return (
    <>
      <JsonLd data={[breadcrumbLd(serverEnv().siteUrl, [{ name: t('app.name'), path: '/' }, { name: organizer.name, path: organizerPath(organizer.slug) }])]} />
      <OrganizerPublic organizer={organizer} />
    </>
  );
}
