import 'server-only';
import type { Conversation, Page } from '@irl/shared';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { requireAuth } from '@/lib/session/server';
import { InboxView } from './InboxView';

/** How far back to look for the open conversation when it isn't on the first page. */
const MAX_PAGES = 5;

export async function inboxPage(activeId?: string) {
  const path = activeId ? `/inbox/${activeId}` : '/inbox';
  const [{ locale }, session] = await Promise.all([getI18n(), requireAuth(path)]);
  const api = serverApi({ token: session.accessToken, lang: locale });
  const first = await load(() => api.conversations.list());
  if (!first.ok) return <ErrorState offline={first.unavailable} action={<RetryButton />} />;

  let active: Conversation | undefined = first.data.items.find((c) => c.id === activeId);
  if (activeId && !active) {
    let cursor = first.data.nextCursor;
    for (let page = 1; page < MAX_PAGES && cursor && !active; page += 1) {
      const next = await load<Page<Conversation>>(() => api.conversations.list(cursor ?? undefined));
      if (!next.ok) break;
      active = next.data.items.find((c) => c.id === activeId);
      cursor = next.data.nextCursor;
    }
    if (!active && !cursor) notFound();
  }
  return <InboxView initial={first.data} activeId={activeId} initialActive={active} />;
}
