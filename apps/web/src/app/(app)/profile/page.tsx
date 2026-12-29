import type { Metadata } from 'next';
import { accountPage, load } from '@/features/social/lib/account-page';
import { OwnProfileView } from '@/features/social/profile/OwnProfileView';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('profile.title'), robots: { index: false, follow: false } };
}

export default async function ProfilePage() {
  const { t } = await getI18n();
  return accountPage({
    path: '/profile',
    title: t('profile.title'),
    render: async ({ session, api }) => {
      const [going, referral] = await Promise.all([load(() => api.me.going({ when: 'upcoming' })), load(() => api.me.referral())]);
      return <OwnProfileView initialUser={session.user} going={going.ok ? going.data.items : null} referral={referral.ok ? referral.data : null} />;
    },
  });
}
