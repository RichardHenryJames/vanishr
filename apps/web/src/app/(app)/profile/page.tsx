import type { Metadata } from 'next';
import { SignedOutState } from '@/components/auth/SignedOutState';
import { ProfileView } from '@/components/profile/ProfileView';
import { ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { pageAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('profile.title'), robots: { index: false, follow: false } };
}

export default async function ProfilePage() {
  const [{ t, locale }, auth] = await Promise.all([getI18n(), pageAuth('/profile')]);
  if (auth.kind === 'signed-in') {
    const api = serverApi({ token: auth.session.accessToken, lang: locale });
    const [going, referral] = await Promise.all([load(() => api.me.going({ when: 'upcoming' })), load(() => api.me.referral())]);
    return <ProfileView initialUser={auth.session.user} going={going.ok ? going.data.items : null} referral={referral.ok ? referral.data : null} />;
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('profile.title')} />
      {auth.kind === 'unavailable' ? <ErrorState offline action={<RetryButton />} /> : <SignedOutState next="/profile" reason="profile" />}
    </div>
  );
}
