import type { Metadata } from 'next';
import { ActivityView } from '@/components/activity/ActivityView';
import { SignedOutState } from '@/components/auth/SignedOutState';
import { ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { oneOf, param, type SearchParams } from '@/lib/params';
import { pageAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('activity.title'), robots: { index: false, follow: false } };
}

export default async function ActivityPage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { t, locale }, auth] = await Promise.all([searchParams, getI18n(), pageAuth('/activity')]);
  const tab = oneOf(param(query.tab), ['all', 'unread', 'invites', 'requests']) ?? 'all';
  if (auth.kind === 'signed-in') {
    const list = await load(() => serverApi({ token: auth.session.accessToken, lang: locale }).notifications.list());
    if (!list.ok) return <ErrorState offline={list.unavailable} action={<RetryButton />} />;
    return <ActivityView initial={list.data} initialTab={tab} />;
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('activity.title')} />
      {auth.kind === 'unavailable' ? <ErrorState offline action={<RetryButton />} /> : <SignedOutState next="/activity" reason="activity" />}
    </div>
  );
}
