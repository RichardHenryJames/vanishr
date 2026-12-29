import type { Metadata } from 'next';
import { SignedOutState } from '@/components/auth/SignedOutState';
import { ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { PlanListView } from '@/features/social/plans/PlanListView';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { pageAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.plans.title'), robots: { index: false, follow: false } };
}

export default async function PlansPage() {
  const [{ t, locale }, auth] = await Promise.all([getI18n(), pageAuth('/plans')]);
  if (auth.kind !== 'signed-in') {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title={t('social.plans.title')} subtitle={t('social.plans.subtitle')} />
        {auth.kind === 'unavailable' ? <ErrorState offline action={<RetryButton />} /> : <SignedOutState next="/plans" reason="create" />}
      </div>
    );
  }
  const api = serverApi({ token: auth.session.accessToken, lang: locale });
  const [plans, invitations] = await Promise.all([load(() => api.me.plans()), load(() => api.me.invitations())]);
  return <PlanListView initial={plans.ok ? plans.data : null} invitations={invitations.ok ? invitations.data.items.filter((i) => i.status === 'pending') : []} />;
}
