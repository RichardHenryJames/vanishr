import type { Metadata } from 'next';
import { accountPage } from '@/features/social/lib/account-page';
import { EditProfileForm } from '@/features/social/profile/EditProfileForm';
import { BackLink } from '@/features/social/ui/Layout';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.edit.title'), robots: { index: false, follow: false } };
}

export default async function EditProfilePage() {
  const { t } = await getI18n();
  return accountPage({
    path: '/profile/edit',
    title: t('social.edit.title'),
    render: ({ session }) => (
      <div className="mx-auto max-w-2xl">
        <BackLink href="/profile">{t('profile.title')}</BackLink>
        <h1 className="sr-only">{t('social.edit.title')}</h1>
        <EditProfileForm me={session.user} />
      </div>
    ),
  });
}
