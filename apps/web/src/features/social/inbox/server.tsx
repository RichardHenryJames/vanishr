import 'server-only';
import type { Conversation } from '@irl/shared';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { requireAuth } from '@/lib/session/server';
import { InboxView } from './InboxView';

export async function inboxPage(activeId?: string) {
  const path = activeId ? `/inbox/${activeId}` : '/inbox';
  const [{ locale }, session] = await Promise.all([getI18n(), requireAuth(path)]);
  const api = serverApi({ token: session.accessToken, lang: locale });
  const first = await load(() => api.conversations.list());
  if (!first.ok) return <ErrorState offline={first.unavailable} action={<RetryButton />} />;

  let active: Conversation | undefined = first.data.items.find((c) => c.id === activeId);
  if (activeId && !active) {
    const found = await load(() => api.conversations.get(activeId));
    if (found.ok) active = found.data;
    else if (found.notFound) notFound();
  }
  return <InboxView initial={first.data} activeId={activeId} initialActive={active} />;
}
