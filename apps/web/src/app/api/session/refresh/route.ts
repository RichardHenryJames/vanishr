import type { AuthResult } from '@irl/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE } from '@/lib/cookies';
import { callApi, clearSessionCookies, csrfGuard, errorResponse, refreshOnce, signedIn, type RefreshOutcome } from '@/lib/session/bff';
import { readJson } from '@/lib/session/route-helpers';
import { jwtExpiry } from '@/lib/session/security';
import type { SessionPayload } from '@/lib/session/types';

export const dynamic = 'force-dynamic';

/**
 * Gives the browser an access token for its memory. If the access cookie is still good it is handed back as is (no rotation,
 * so opening a page never burns a refresh token). With `{ force: true }`, or when the access cookie is gone, the refresh token
 * is rotated at the API and both cookies are rewritten.
 */
export async function POST(req: NextRequest) {
  const blocked = csrfGuard(req);
  if (blocked) return blocked;
  const body = await readJson(req);
  const force = body?.force === true;

  const refreshToken = req.cookies.get(COOKIE.refresh)?.value;
  if (!refreshToken) return respondSignedOut(req);

  const access = req.cookies.get(COOKIE.access)?.value;
  const exp = access ? jwtExpiry(access) : null;
  if (!force && access && exp && exp * 1000 - Date.now() > 60_000) {
    const payload: SessionPayload = { accessToken: access, accessTokenExpiresAt: new Date(exp * 1000).toISOString() };
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  }

  const outcome = await refreshOnce(refreshToken, async (): Promise<RefreshOutcome> => {
    try {
      const res = await callApi(req, '/v1/auth/refresh', { refreshToken });
      if (res.ok) return { ok: true, auth: (await res.json()) as AuthResult };
      return { ok: false, status: res.status, code: res.status === 401 ? 'unauthorized' : 'internal', message: 'Could not refresh.' };
    } catch {
      return { ok: false, status: 502, code: 'internal', message: 'The service is not reachable.' };
    }
  });

  if (outcome.ok) return signedIn(req, outcome.auth);
  // A network problem or a rate limit must not sign the user out; only a refusal of the token does.
  if (outcome.status === 429) return errorResponse(429, 'rate_limited', outcome.message);
  if (outcome.status >= 500) return errorResponse(502, 'internal', outcome.message);
  return respondSignedOut(req);
}

function respondSignedOut(req: NextRequest) {
  const res = errorResponse(401, 'unauthorized', 'Signed out.');
  clearSessionCookies(res, req);
  return res;
}
