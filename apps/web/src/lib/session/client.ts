import { ApiError, type ApiErrorBody } from '@irl/shared';
import { COOKIE } from '@/lib/cookies';
import { CSRF_HEADER, CSRF_VALUE, type SessionPayload } from './types';

/**
 * Browser side of the session. The access token lives in this module's memory only (never in storage); the refresh token is an
 * httpOnly cookie that JavaScript cannot read. A page load therefore asks `/api/session/refresh` for a token when it needs one.
 */
let current: { value: string; expiresAt: number } | null = null;
let inflight: Promise<SessionPayload | null> | null = null;
const listeners = new Set<(payload: SessionPayload | null) => void>();

const STILL_GOOD_MS = 30_000;

export function hasSessionHint(): boolean {
  return typeof document !== 'undefined' && document.cookie.split('; ').some((c) => c === `${COOKIE.hint}=1`);
}

export function subscribeSession(fn: (payload: SessionPayload | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function acceptSession(payload: SessionPayload | null): void {
  current = payload ? { value: payload.accessToken, expiresAt: Date.parse(payload.accessTokenExpiresAt) } : null;
  for (const fn of listeners) fn(payload);
}

export function peekAccessToken(): string | null {
  return current && current.expiresAt - Date.now() > STILL_GOOD_MS ? current.value : null;
}

/** POST to the web server's own session routes with the CSRF header. Throws `ApiError` with the API's code on failure. */
export async function bff<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/session${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', [CSRF_HEADER]: CSRF_VALUE },
    body: JSON.stringify(body ?? {}),
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const json = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    const e = (json as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, e?.code ?? 'internal', e?.message ?? `Request failed (${res.status})`, e?.fields);
  }
  return json as T;
}

/**
 * Asks the server for a token. One request at a time per tab, and one at a time across tabs (Web Locks), because refresh tokens
 * rotate. Resolves null when the session is gone; rejects only for transient failures (network, 5xx).
 */
export function refreshSession(force = false): Promise<SessionPayload | null> {
  if (inflight) return inflight;
  const run = async (): Promise<SessionPayload | null> => {
    if (!force) {
      const kept = peekAccessToken();
      if (kept && current) return { accessToken: kept, accessTokenExpiresAt: new Date(current.expiresAt).toISOString() };
    }
    try {
      const payload = await bff<SessionPayload>('/refresh', { force });
      acceptSession(payload);
      return payload;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        acceptSession(null);
        return null;
      }
      throw error;
    }
  };
  // The DOM typings do not unwrap the callback's promise, the runtime does.
  const locked: Promise<SessionPayload | null> =
    typeof navigator !== 'undefined' && 'locks' in navigator
      ? (navigator.locks.request('irl-session-refresh', run) as unknown as Promise<SessionPayload | null>)
      : run();
  inflight = locked.finally(() => {
    inflight = null;
  });
  return inflight;
}

/** The token API calls should carry, or null for anonymous visitors. Never triggers a request when there is no session hint. */
export async function getAccessToken(): Promise<string | null> {
  const kept = peekAccessToken();
  if (kept) return kept;
  if (!hasSessionHint()) return null;
  try {
    return (await refreshSession())?.accessToken ?? null;
  } catch {
    return null;
  }
}
