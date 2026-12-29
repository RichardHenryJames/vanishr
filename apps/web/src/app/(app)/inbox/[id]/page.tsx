import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { inboxPage } from '@/features/social/inbox/server';
import { getI18n } from '@/i18n/server';
import { isUuid } from '@/lib/params';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.inbox.title'), robots: { index: false, follow: false } };
}

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  return inboxPage(id);
}
