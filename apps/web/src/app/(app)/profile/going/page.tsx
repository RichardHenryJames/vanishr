import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/PageHeader';
import { accountPage } from '@/features/social/lib/account-page';
import { GoingList } from '@/features/social/profile/Lists';
import { BackLink } from '@/features/social/ui/Layout';
import { getI18n } from '@/i18n/server';
import type { SearchParams } from '@/lib/params';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.profile.goingTitle'), robots: { index: false, follow: false } };
}

export default async function GoingPage({ searchParams }: { searchParams: SearchParams }) {
  const [{ t }, query] = await Promise.all([getI18n(), searchParams]);
  return accountPage({
    path: '/profile/going',
    title: t('social.profile.goingTitle'),
    render: () => (
      <div>
        <BackLink href="/profile">{t('profile.title')}</BackLink>
        <PageHeader title={t('social.profile.goingTitle')} />
        <GoingList initialKind={query.tab === 'events' ? 'events' : 'places'} />
      </div>
    ),
  });
}
