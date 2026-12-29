import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { OnboardingFlow } from '@/components/auth/OnboardingFlow';
import { getI18n } from '@/i18n/server';
import { param, type SearchParams } from '@/lib/params';
import { safeNext } from '@/lib/redirect';
import { requireAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('onboarding.cityTitle'), robots: { index: false } };
}

export default async function OnboardingPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNext(param((await searchParams).next, 300), '/');
  const session = await requireAuth(`/onboarding?next=${encodeURIComponent(next)}`);
  if (session.user.onboardingDone) redirect(next);
  return <OnboardingFlow next={next} />;
}
