import 'server-only';
import type { Me } from '@irl/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { load, serverApi } from '@/lib/api/server';
import { COOKIE } from '@/lib/cookies';
import { safeNext, signInHref } from '@/lib/redirect';

export interface Session {
  user: Me;
  /** Access token for server-side API calls on behalf of this user. Never serialised to the client. */
  accessToken: string;
}

/** True when the browser says it has a session (the hint cookie). It may still have expired. */
export async function hasSessionHint(): Promise<boolean> {
  return (await cookies()).get(COOKIE.hint)?.value === '1';
}

/**
 * The signed-in user for this request, or null. Reads only the short-lived `irl_at` cookie: server components cannot set cookies,
 * so they must never rotate the refresh token. When the access cookie has expired the browser restores it through `/session/restore`.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const accessToken = (await cookies()).get(COOKIE.access)?.value;
  if (!accessToken) return null;
  const result = await load(() => serverApi({ token: accessToken }).me.get());
  return result.ok ? { user: result.data, accessToken } : null;
});

/**
 * For pages that need a signed-in user. Redirects to the sign-in page, or to the silent restore page when the browser still holds
 * a refresh token. `next` is the path to return to.
 */
export async function requireAuth(next: string, reason?: string): Promise<Session> {
  const session = await getSession();
  if (session) return session;
  if (await hasSessionHint()) redirect(`/session/restore?next=${encodeURIComponent(safeNext(next, '/'))}`);
  redirect(signInHref(next, reason));
}
