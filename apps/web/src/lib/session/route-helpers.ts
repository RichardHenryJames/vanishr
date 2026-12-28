import 'server-only';
import type { AuthResult } from '@irl/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { callApi, csrfGuard, errorResponse, passError, signedIn } from './bff';

const asString = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined);

export async function readJson(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const pick = {
  string: asString,
  adult: (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined),
};

/**
 * Shared shell of the BFF auth routes: CSRF guard, JSON body, one upstream call, then either the passed-through error or a
 * session. The refresh token goes into the cookie and never into the response body.
 */
export async function authProxy(
  req: NextRequest,
  path: string,
  build: (body: Record<string, unknown>) => Record<string, unknown> | null,
  onOk: 'session' | 'empty',
): Promise<NextResponse> {
  const blocked = csrfGuard(req);
  if (blocked) return blocked;
  const body = await readJson(req);
  const upstream = body ? build(body) : null;
  if (!upstream) return errorResponse(400, 'validation_failed', 'Check the details and try again.');
  let res: Response;
  try {
    res = await callApi(req, path, upstream);
  } catch {
    return errorResponse(502, 'internal', 'The service is not reachable.');
  }
  if (!res.ok) return passError(res);
  if (onOk === 'empty') return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  return signedIn(req, (await res.json()) as AuthResult);
}
