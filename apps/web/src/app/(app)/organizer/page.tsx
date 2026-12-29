import type { Metadata } from 'next';
import { accountPage, load } from '@/features/social/lib/account-page';
import { OrganizerHome } from '@/features/social/organizer/OrganizerHome';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.organizer.title'), robots: { index: false, follow: false } };
}

export default async function OrganizerPage() {
  const { t } = await getI18n();
  return accountPage({
    path: '/organizer',
    title: t('social.organizer.title'),
    render: async ({ api }) => {
      const mine = await load(() => api.me.organizers());
      return <OrganizerHome initial={mine.ok ? mine.data : null} />;
    },
  });
}
