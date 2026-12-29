import type { Metadata } from 'next';
import { inboxPage } from '@/features/social/inbox/server';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.inbox.title'), robots: { index: false, follow: false } };
}

export default function InboxPage() {
  return inboxPage();
}
