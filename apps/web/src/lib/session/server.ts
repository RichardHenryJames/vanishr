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

interface SessionState {
  session: Session | null;
  /** The access cookie is there but `/v1/me` could not be reached: not the same as being signed out. */
  unavailable: boolean;
}

const sessionState = cache(async (): Promise<SessionState> => {
  const accessToken = (await cookies()).get(COOKIE.access)?.value;
  if (!accessToken) return { session: null, unavailable: false };
  const result = await load(() => serverApi({ token: accessToken }).me.get());
  if (result.ok) return { session: { user: result.data, accessToken }, unavailable: false };
  return { session: null, unavailable: result.unavailable };
});

/**
 * The signed-in user for this request, or null. Reads only the short-lived `irl_at` cookie: server components cannot set cookies,
 * so they must never rotate the refresh token. When the access cookie has expired the browser restores it through `/session/restore`.
 */
export async function getSession(): Promise<Session | null> {
  return (await sessionState()).session;
}

export type PageAuth = { kind: 'signed-in'; session: Session } | { kind: 'signed-out' } | { kind: 'unavailable' };

/**
 * For account pages that show their own signed-out state. Redirects to the silent restore page when the browser still holds a
 * refresh token. `next` is the path to return to.
 */
export async function pageAuth(next: string): Promise<PageAuth> {
  const { session, unavailable } = await sessionState();
  if (session) return { kind: 'signed-in', session };
  if (unavailable) return { kind: 'unavailable' };
  if (await hasSessionHint()) redirect(`/session/restore?next=${encodeURIComponent(safeNext(next, '/'))}`);
  return { kind: 'signed-out' };
}

/** For pages that are useless without an account (onboarding). Redirects to sign-in (or restore); `next` is the path to return to. */
export async function requireAuth(next: string, reason?: string): Promise<Session> {
  const auth = await pageAuth(next);
  if (auth.kind === 'signed-in') return auth.session;
  if (auth.kind === 'unavailable') throw new Error('api-unavailable');
  redirect(signInHref(next, reason));
}
