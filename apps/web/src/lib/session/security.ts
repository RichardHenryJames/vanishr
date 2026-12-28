import { CSRF_HEADER, CSRF_VALUE } from './types';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.localhost');
}

export type CsrfResult = { ok: true } | { ok: false; reason: 'missing-header' | 'bad-origin' | 'no-origin' };

/**
 * CSRF protection for the session BFF. Two independent checks have to pass for any state-changing request:
 *  1. the custom `X-IRL-CSRF` header (a cross-site page cannot add it without a CORS preflight, which we never grant);
 *  2. an `Origin` header that matches this site (or, when a browser omits it, `Sec-Fetch-Site: same-origin`).
 * `allowedOrigins` holds the configured site origin plus the origin this request arrived on.
 */
export function checkCsrf(method: string, headers: Pick<Headers, 'get'>, allowedOrigins: string[]): CsrfResult {
  if (SAFE_METHODS.has(method.toUpperCase())) return { ok: true };
  if (headers.get(CSRF_HEADER) !== CSRF_VALUE) return { ok: false, reason: 'missing-header' };
  const origin = headers.get('origin');
  if (origin) return allowedOrigins.includes(origin) ? { ok: true } : { ok: false, reason: 'bad-origin' };
  const site = headers.get('sec-fetch-site');
  if (site === 'same-origin' || site === 'none') return { ok: true };
  return { ok: false, reason: 'no-origin' };
}

export interface CookieSpec {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
}

const SIXTY_DAYS = 60 * 60 * 24 * 60;

/** Refresh token: httpOnly, Secure except on localhost, SameSite=Lax, and sent only to `/api/session/*`. */
export function refreshCookie(hostname: string): CookieSpec {
  return { httpOnly: true, secure: !isLocalHost(hostname), sameSite: 'lax', path: '/api/session', maxAge: SIXTY_DAYS };
}

/** Access token cookie for server rendering. Lives as long as the token does (minus a safety margin). */
export function accessCookie(hostname: string, expiresAt: string, now = Date.now()): CookieSpec {
  const seconds = Math.floor((Date.parse(expiresAt) - now) / 1000) - 20;
  return { httpOnly: true, secure: !isLocalHost(hostname), sameSite: 'lax', path: '/', maxAge: Math.max(0, seconds) };
}

/** A flag that says "this browser has a session" so the client knows whether to call `/api/session/refresh`. Not a credential. */
export function hintCookie(hostname: string): CookieSpec {
  return { httpOnly: false, secure: !isLocalHost(hostname), sameSite: 'lax', path: '/', maxAge: SIXTY_DAYS };
}

/** Seconds since epoch from a JWT `exp` claim without verifying it (the API verifies; this only decides whether to ask for a new one). */
export function jwtExpiry(token: string): number | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as { exp?: unknown };
    return typeof json.exp === 'number' ? json.exp : null;
  } catch {
    return null;
  }
}
