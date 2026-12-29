import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { OrganizerDashboard } from '@/features/social/organizer/OrganizerDashboard';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { isUuid, oneOf, param, type SearchParams } from '@/lib/params';
import { requireAuth } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('social.organizer.title'), robots: { index: false, follow: false } };
}

export default async function OrganizerDashboardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const [{ id }, query, { locale }] = await Promise.all([params, searchParams, getI18n()]);
  if (!isUuid(id)) notFound();
  const session = await requireAuth(`/organizer/${id}`);
  const organizer = await load(() => serverApi({ token: session.accessToken, lang: locale }).organizers.get(id));
  if (!organizer.ok) {
    if (organizer.notFound) notFound();
    return <ErrorState offline={organizer.unavailable} action={<RetryButton />} />;
  }
  if (!organizer.data.canEdit) notFound();
  const tab = oneOf(param(query.tab), ['insights', 'events', 'updates', 'settings']) ?? 'insights';
  return <OrganizerDashboard key={organizer.data.id} initial={organizer.data} initialTab={tab} />;
}
