import type { Metadata } from 'next';
import { ActivityView } from '@/components/activity/ActivityView';
import { SignedOutState } from '@/components/auth/SignedOutState';
import { ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { pageAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('activity.title'), robots: { index: false, follow: false } };
}

export default async function ActivityPage() {
  const [{ t, locale }, auth] = await Promise.all([getI18n(), pageAuth('/activity')]);
  if (auth.kind === 'signed-in') {
    const list = await load(() => serverApi({ token: auth.session.accessToken, lang: locale }).notifications.list());
    if (!list.ok) return <ErrorState offline={list.unavailable} action={<RetryButton />} />;
    return <ActivityView initial={list.data} />;
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('activity.title')} />
      {auth.kind === 'unavailable' ? <ErrorState offline action={<RetryButton />} /> : <SignedOutState next="/activity" reason="activity" />}
    </div>
  );
}
