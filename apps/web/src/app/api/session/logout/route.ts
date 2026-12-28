import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE } from '@/lib/cookies';
import { callApi, clearSessionCookies, csrfGuard } from '@/lib/session/bff';

export const dynamic = 'force-dynamic';

/** Revokes the refresh token family at the API (best effort) and clears every session cookie. Always succeeds for the browser. */
export async function POST(req: NextRequest) {
  const blocked = csrfGuard(req);
  if (blocked) return blocked;
  const refreshToken = req.cookies.get(COOKIE.refresh)?.value;
  if (refreshToken) {
    try {
      await callApi(req, '/v1/auth/logout', { refreshToken });
    } catch {
      // The cookies are cleared either way; the token expires on its own if the API was unreachable.
    }
  }
  const res = new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  clearSessionCookies(res, req);
  return res;
}
