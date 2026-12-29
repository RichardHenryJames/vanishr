import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { PlanDetailView } from '@/features/social/plans/PlanDetailView';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { isUuid, type SearchParams } from '@/lib/params';
import { requireAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.plans.title'), robots: { index: false, follow: false } };
}

export default async function PlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const [{ id }, query, { locale }] = await Promise.all([params, searchParams, getI18n()]);
  if (!isUuid(id)) notFound();
  const session = await requireAuth(`/plans/${id}`);
  const plan = await load(() => serverApi({ token: session.accessToken, lang: locale }).plans.get(id));
  if (!plan.ok) {
    if (plan.notFound) notFound();
    return <ErrorState offline={plan.unavailable} action={<RetryButton />} />;
  }
  return <PlanDetailView key={plan.data.id} initial={plan.data} openInvite={query.invite === '1'} />;
}
