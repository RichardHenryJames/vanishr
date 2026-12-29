import type { Metadata } from 'next';
import { cache } from 'react';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { RetryButton } from '@/components/ui/RetryButton';
import { SharedPlanView } from '@/features/social/plans/SharedPlanView';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getSession } from '@/lib/session/server';

const getPreview = cache(async (token: string) => {
  const [{ locale }, session] = await Promise.all([getI18n(), getSession()]);
  // The generated client sends no token for previews, so the signed-in viewer's block list applies only when they join.
  return load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 30 }).plans.preview(token));
});

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const [{ token }, { t }] = await Promise.all([params, getI18n()]);
  const preview = await getPreview(token);
  const title = preview.ok ? t('social.preview.metaTitle', { name: preview.data.host.displayName, title: preview.data.title }) : t('social.preview.gone');
  return { title, description: t('social.preview.metaDescription'), robots: { index: false, follow: false }, openGraph: { title, description: t('social.preview.metaDescription') } };
}

export default async function SharedPlanPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { t }] = await Promise.all([params, getI18n()]);
  const preview = await getPreview(token);
  if (!preview.ok) {
    if (preview.notFound) return <EmptyState art="no-plans" title={t('social.preview.gone')} body={t('social.preview.goneBody')} action={<LinkButton href="/">{t('social.preview.explore')}</LinkButton>} />;
    return <ErrorState offline={preview.unavailable} action={<RetryButton />} />;
  }
  return <SharedPlanView token={token} preview={preview.data} />;
}
