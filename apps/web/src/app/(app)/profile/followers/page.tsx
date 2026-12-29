import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/PageHeader';
import { accountPage } from '@/features/social/lib/account-page';
import { PeopleTabs } from '@/features/social/profile/PeopleTabs';
import { BackLink } from '@/features/social/ui/Layout';
import { getI18n } from '@/i18n/server';
import { oneOf, param, type SearchParams } from '@/lib/params';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.profile.followers'), robots: { index: false, follow: false } };
}

export default async function MyFollowersPage({ searchParams }: { searchParams: SearchParams }) {
  const [{ t }, query] = await Promise.all([getI18n(), searchParams]);
  const tab = oneOf(param(query.tab), ['followers', 'following', 'requests']) ?? 'followers';
  return accountPage({
    path: '/profile/followers',
    title: t('social.profile.followers'),
    render: ({ session }) => (
      <div className="mx-auto max-w-2xl">
        <BackLink href="/profile">{t('profile.title')}</BackLink>
        <PageHeader title={session.user.displayName} subtitle={`@${session.user.username}`} />
        <PeopleTabs userId={session.user.id} initialTab={tab} self />
      </div>
    ),
  });
}
