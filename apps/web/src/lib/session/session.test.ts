// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as logout } from '@/app/api/session/logout/route';
import { POST as refresh } from '@/app/api/session/refresh/route';
import { POST as verify } from '@/app/api/session/email/verify/route';
import { safeNext, signInHref } from '@/lib/redirect';
import { accessCookie, checkCsrf, refreshCookie } from './security';
import { CSRF_HEADER, CSRF_VALUE } from './types';

vi.mock('server-only', () => ({}));

const SITE = 'https://irl.example';

function request(path: string, init: { body?: unknown; origin?: string | null; csrf?: boolean; cookie?: string; site?: string } = {}) {
  const { body = {}, origin = SITE, csrf = true, cookie, site = SITE } = init;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) headers.origin = origin;
  if (csrf) headers[CSRF_HEADER] = CSRF_VALUE;
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`${site}/api/session${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
}

const jwt = (expiresInSeconds: number) => `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds })).toString('base64url')}.s`;

const authResult = () => ({
  accessToken: jwt(900),
  accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshToken: 'rt-new',
  user: { id: 'u1' },
  isNewUser: false,
});

const api = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
  vi.stubGlobal('fetch', api);
  api.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('CSRF rules', () => {
  const check = (headers: Record<string, string>) => checkCsrf('POST', new Headers(headers), [SITE]);

  it('needs both the custom header and our origin', () => {
    expect(check({ origin: SITE })).toEqual({ ok: false, reason: 'missing-header' });
    expect(check({ [CSRF_HEADER]: CSRF_VALUE, origin: 'https://evil.example' })).toEqual({ ok: false, reason: 'bad-origin' });
    expect(check({ [CSRF_HEADER]: CSRF_VALUE })).toEqual({ ok: false, reason: 'no-origin' });
    expect(check({ [CSRF_HEADER]: CSRF_VALUE, 'sec-fetch-site': 'same-origin' })).toEqual({ ok: true });
    expect(check({ [CSRF_HEADER]: CSRF_VALUE, origin: SITE })).toEqual({ ok: true });
  });

  it('scopes and protects the cookies', () => {
    expect(refreshCookie('irl.example')).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/api/session' });
    expect(refreshCookie('localhost').secure).toBe(false);
    expect(accessCookie('irl.example', new Date(100_000).toISOString(), 0).maxAge).toBe(80);
    expect(accessCookie('irl.example', new Date(0).toISOString(), 50_000).maxAge).toBe(0);
  });

  it('never redirects off site', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/a\nb', 'javascript:alert(1)']) expect(safeNext(bad)).toBe('/');
    expect(safeNext('/explore?q=a')).toBe('/explore?q=a');
    expect(signInHref('//evil.example')).toBe('/sign-in');
  });
});

describe('session BFF', () => {
  it('rejects a cross-site sign-in without calling the API', async () => {
    const res = await verify(request('/email/verify', { origin: 'https://evil.example', body: { email: 'a@b.co', code: '123456' } }));
    expect(res.status).toBe(403);
    expect(api).not.toHaveBeenCalled();
  });

  it('keeps the refresh token in an httpOnly cookie and out of the response body', async () => {
    api.mockResolvedValue(Response.json(authResult()));
    const res = await verify(request('/email/verify', { body: { email: ' a@b.co ', code: '123456', adultConfirmed: true } }));
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toContain('rt-new');
    const cookies = res.headers.getSetCookie();
    const rt = cookies.find((c) => c.startsWith('irl_rt='))!;
    expect(rt).toContain('rt-new');
    expect(rt).toMatch(/HttpOnly/i);
    expect(rt).toMatch(/Secure/i);
    expect(rt).toMatch(/SameSite=lax/i);
    expect(rt).toContain('Path=/api/session');
    expect(cookies.find((c) => c.startsWith('irl_at='))).toMatch(/HttpOnly/i);
    expect(cookies.find((c) => c.startsWith('irl_s='))).not.toMatch(/HttpOnly/i);
    expect(JSON.parse(String(api.mock.calls[0]![1]!.body))).toEqual({ email: 'a@b.co', code: '123456', adultConfirmed: true });
  });

  it('passes API field errors through and sets no cookie', async () => {
    api.mockResolvedValue(Response.json({ error: { code: 'validation_failed', message: 'Wrong code', fields: { code: 'Wrong' } } }, { status: 400 }));
    const res = await verify(request('/email/verify', { body: { email: 'a@b.co', code: '000000' } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.fields).toEqual({ code: 'Wrong' });
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('hands back a still-valid access token without rotating', async () => {
    const res = await refresh(request('/refresh', { cookie: `irl_rt=rt-1; irl_at=${jwt(600)}` }));
    expect(res.status).toBe(200);
    expect(api).not.toHaveBeenCalled();
  });

  it('rotates once when two tabs refresh with the same token', async () => {
    api.mockImplementation(async () => Response.json(authResult()));
    const [a, b] = await Promise.all([refresh(request('/refresh', { cookie: 'irl_rt=rt-shared' })), refresh(request('/refresh', { cookie: 'irl_rt=rt-shared' }))]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('signs out on a refused token but not when the API is down', async () => {
    api.mockResolvedValueOnce(Response.json({ error: { code: 'unauthorized', message: 'no' } }, { status: 401 }));
    const refused = await refresh(request('/refresh', { cookie: 'irl_rt=rt-refused' }));
    expect(refused.status).toBe(401);
    expect(refused.headers.getSetCookie().find((c) => c.startsWith('irl_rt='))).toContain('Max-Age=0');

    api.mockRejectedValueOnce(new Error('down'));
    const down = await refresh(request('/refresh', { cookie: 'irl_rt=rt-down' }));
    expect(down.status).toBe(502);
    expect(down.headers.getSetCookie()).toEqual([]);

    api.mockResolvedValueOnce(Response.json({ error: { code: 'rate_limited', message: 'slow down' } }, { status: 429 }));
    const limited = await refresh(request('/refresh', { cookie: 'irl_rt=rt-limited' }));
    expect(limited.status).toBe(429);
    expect(limited.headers.getSetCookie()).toEqual([]);
  });

  it('forwards the visitor address our ingress added, with the shared secret', async () => {
    vi.stubEnv('API_PROXY_SECRET', 's'.repeat(40));
    api.mockResolvedValue(Response.json(authResult()));
    const req = request('/refresh', { cookie: 'irl_rt=rt-ip' });
    req.headers.set('x-forwarded-for', '10.9.9.9, 203.0.113.7');
    await refresh(req);
    const sent = api.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(sent['X-Irl-Client-Ip']).toBe('203.0.113.7');
    expect(sent['X-Irl-Proxy-Secret']).toBe('s'.repeat(40));
  });

  it('clears the cookies on sign-out even if the API cannot be reached', async () => {
    api.mockRejectedValue(new Error('down'));
    const res = await logout(request('/logout', { cookie: 'irl_rt=rt-2' }));
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie().filter((c) => c.includes('Max-Age=0'))).toHaveLength(3);
  });
});
