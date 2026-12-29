import type { Metadata } from 'next';
import { OfflineContent } from '@/components/ui/OfflineContent';
import { getI18n } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('offline.title'), robots: { index: false } };
}

/** Cached by the service worker (without cookies) and shown when a navigation fails. */
export default function OfflinePage() {
  return <OfflineContent />;
}
