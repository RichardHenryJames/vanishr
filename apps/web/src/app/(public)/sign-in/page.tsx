import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignInPanel } from '@/components/auth/SignInPanel';
import { getI18n } from '@/i18n/server';
import { param, type SearchParams } from '@/lib/params';
import { safeNext } from '@/lib/redirect';
import { isValidReferral } from '@/lib/referral';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('nav.signIn'), robots: { index: false, follow: true } };
}

const REASONS = { activity: 'auth.reasonActivity', profile: 'auth.reasonProfile', create: 'auth.reasonCreate' } as const;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { t }, session] = await Promise.all([searchParams, getI18n(), getSession()]);
  const next = safeNext(param(query.next, 300), '/');
  if (session) redirect(next);
  const reason = param(query.reason);
  const ref = param(query.ref, 40);
  return (
    <div className="mx-auto w-full max-w-md rounded-xl bg-raised p-6 shadow-raised reveal sm:mt-6 sm:p-8">
      <SignInPanel
        next={next}
        reason={reason && reason in REASONS ? t(REASONS[reason as keyof typeof REASONS]) : undefined}
        referral={isValidReferral(ref) ? ref : undefined}
      />
    </div>
  );
}
