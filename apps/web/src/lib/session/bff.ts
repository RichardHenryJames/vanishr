import 'server-only';
import type { ApiErrorBody, AuthResult } from '@irl/shared';
import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE } from '@/lib/cookies';
import { serverEnv } from '@/lib/env';
import { accessCookie, checkCsrf, hintCookie, refreshCookie } from './security';
import type { SessionPayload } from './types';

/** Rejects a state-changing request that is not clearly from this site's own pages. Returns a response to send, or null to continue. */
export function csrfGuard(req: NextRequest): NextResponse | null {
  const env = serverEnv();
  const allowed = new Set<string>([new URL(env.siteUrl).origin, req.nextUrl.origin]);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (host) {
    const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
    allowed.add(`${proto}://${host}`);
  }
  const result = checkCsrf(req.method, req.headers, [...allowed]);
  return result.ok ? null : errorResponse(403, 'forbidden', 'Request blocked.');
}

export function errorResponse(status: number, code: ApiErrorBody['error']['code'], message: string, fields?: Record<string, string>) {
  const body: ApiErrorBody = { error: { code, message, ...(fields ? { fields } : {}) } };
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// The last entry is the one our own ingress appended; earlier ones are whatever the browser sent.
function clientIp(req: NextRequest): string | undefined {
  const chain = req.headers.get('x-forwarded-for');
  return chain?.split(',').at(-1)?.trim() || undefined;
}

/** POSTs JSON to the API from the server. Bodies and tokens are never logged. */
export async function callApi(req: NextRequest, path: string, body: unknown): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const lang = req.cookies.get(COOKIE.lang)?.value;
  if (lang === 'en' || lang === 'hi') headers['Accept-Language'] = lang;
  const ip = clientIp(req);
  if (ip) headers['X-Forwarded-For'] = ip;
  const { apiInternalUrl, apiProxySecret } = serverEnv();
  if (apiProxySecret) {
    headers['X-Irl-Proxy-Secret'] = apiProxySecret;
    if (ip) headers['X-Irl-Client-Ip'] = ip;
  }
  return fetch(`${apiInternalUrl}${path}`, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store' });
}

/** Passes an API error (status, code, message, field errors) through to the browser without echoing anything else. */
export async function passError(res: Response): Promise<NextResponse> {
  let parsed: ApiErrorBody | null = null;
  try {
    parsed = (await res.json()) as ApiErrorBody;
  } catch {
    parsed = null;
  }
  const retry = res.headers.get('retry-after');
  const out = errorResponse(res.status, parsed?.error?.code ?? 'internal', parsed?.error?.message ?? 'Request failed.', parsed?.error?.fields);
  if (retry) out.headers.set('Retry-After', retry);
  return out;
}

export function writeSessionCookies(res: NextResponse, req: NextRequest, auth: Pick<AuthResult, 'accessToken' | 'accessTokenExpiresAt' | 'refreshToken'>) {
  const host = req.nextUrl.hostname;
  res.cookies.set(COOKIE.refresh, auth.refreshToken, refreshCookie(host));
  res.cookies.set(COOKIE.access, auth.accessToken, accessCookie(host, auth.accessTokenExpiresAt));
  res.cookies.set(COOKIE.hint, '1', hintCookie(host));
}

export function clearSessionCookies(res: NextResponse, req: NextRequest) {
  const host = req.nextUrl.hostname;
  res.cookies.set(COOKIE.refresh, '', { ...refreshCookie(host), maxAge: 0 });
  res.cookies.set(COOKIE.access, '', { ...accessCookie(host, new Date(0).toISOString()), maxAge: 0 });
  res.cookies.set(COOKIE.hint, '', { ...hintCookie(host), maxAge: 0 });
}

/** Sign-in succeeded: store the cookies and return everything except the refresh token. */
export function signedIn(req: NextRequest, auth: AuthResult): NextResponse {
  const payload: SessionPayload = { accessToken: auth.accessToken, accessTokenExpiresAt: auth.accessTokenExpiresAt, user: auth.user, isNewUser: auth.isNewUser };
  const res = NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  writeSessionCookies(res, req, auth);
  return res;
}

export type RefreshOutcome = { ok: true; auth: AuthResult } | { ok: false; status: number; code: ApiErrorBody['error']['code']; message: string };

const inflight = new Map<string, { at: number; result: Promise<RefreshOutcome> }>();

/**
 * Refresh tokens rotate, and reusing a rotated one revokes the whole family. Two requests carrying the same token within a few
 * seconds (two tabs, a retry) must therefore share one upstream call; the second caller gets the first caller's new pair.
 */
export function refreshOnce(token: string, run: () => Promise<RefreshOutcome>): Promise<RefreshOutcome> {
  const key = createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  for (const [k, v] of inflight) if (now - v.at > 15_000) inflight.delete(k);
  const hit = inflight.get(key);
  if (hit) return hit.result;
  const result = run();
  inflight.set(key, { at: now, result });
  return result;
}
