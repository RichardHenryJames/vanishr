import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/PageHeader';
import { accountPage } from '@/features/social/lib/account-page';
import { BlockedList } from '@/features/social/profile/Lists';
import { BackLink } from '@/features/social/ui/Layout';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.profile.blockedTitle'), robots: { index: false, follow: false } };
}

export default async function BlockedPage() {
  const { t } = await getI18n();
  return accountPage({
    path: '/profile/blocked',
    title: t('social.profile.blockedTitle'),
    render: () => (
      <div className="mx-auto max-w-2xl">
        <BackLink href="/profile">{t('profile.title')}</BackLink>
        <PageHeader title={t('social.profile.blockedTitle')} />
        <BlockedList />
      </div>
    ),
  });
}
