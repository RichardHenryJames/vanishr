import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/PageHeader';
import { accountPage, load } from '@/features/social/lib/account-page';
import { SavedList } from '@/features/social/profile/Lists';
import { BackLink } from '@/features/social/ui/Layout';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.profile.savedTitle'), robots: { index: false, follow: false } };
}

export default async function SavedPage() {
  const { t } = await getI18n();
  return accountPage({
    path: '/profile/saved',
    title: t('social.profile.savedTitle'),
    render: async ({ api }) => {
      const saved = await load(() => api.me.saved());
      return (
        <div>
          <BackLink href="/profile">{t('profile.title')}</BackLink>
          <PageHeader title={t('social.profile.savedTitle')} />
          <SavedList initial={saved.ok ? saved.data : null} />
        </div>
      );
    },
  });
}
