import 'server-only';
import type { ReactNode } from 'react';
import { SignedOutState } from '@/components/auth/SignedOutState';
import { ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { pageAuth, type Session } from '@/lib/session/server';

export interface AccountContext {
  session: Session;
  api: ReturnType<typeof serverApi>;
}

/**
 * The frame of a private page: signed-out visitors see what lives there and a way in; an unreachable API says so; otherwise
 * `render` gets the session and a server API client for it.
 */
export async function accountPage({
  path,
  title,
  reason = 'profile',
  render,
}: {
  path: string;
  title: string;
  reason?: 'profile' | 'create' | 'activity';
  render: (context: AccountContext) => Promise<ReactNode> | ReactNode;
}): Promise<ReactNode> {
  const [{ locale }, auth] = await Promise.all([getI18n(), pageAuth(path)]);
  if (auth.kind === 'signed-in') return render({ session: auth.session, api: serverApi({ token: auth.session.accessToken, lang: locale }) });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={title} />
      {auth.kind === 'unavailable' ? <ErrorState offline action={<RetryButton />} /> : <SignedOutState next={path} reason={reason} />}
    </div>
  );
}

export { load };
