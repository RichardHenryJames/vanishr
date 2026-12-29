import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, createApiClient, dayLabel, formatDistance, formatEventWhen, eventPath, cssVariables, light } from '../src/index';

test('formatDistance rounds sensibly', () => {
  assert.equal(formatDistance(0.43), '400 m');
  assert.equal(formatDistance(2.14), '2.1 km');
  assert.equal(formatDistance(18.6), '19 km');
  assert.equal(formatDistance(null), null);
});

test('dates are shown in the event time zone', () => {
  const now = new Date('2026-01-03T10:00:00Z');
  assert.equal(dayLabel('2026-01-03T14:00:00Z', 'Asia/Kolkata', 'en', now), 'Today');
  assert.equal(dayLabel('2026-01-04T05:00:00Z', 'Asia/Kolkata', 'en', now), 'Tomorrow');
  // 20:00 UTC on the 3rd is already 01:30 on the 4th in India
  assert.equal(dayLabel('2026-01-03T20:00:00Z', 'Asia/Kolkata', 'en', now), 'Tomorrow');
  assert.match(formatEventWhen('2026-01-03T14:00:00Z', 'Asia/Kolkata', 'en'), /7:30\s?pm/i);
});

test('public paths follow /{city}/events/{slug}', () => {
  assert.equal(eventPath('blr', 'live-music-weekend'), '/blr/events/live-music-weekend');
});

test('css variables cover every colour token', () => {
  const vars = cssVariables('light');
  assert.equal(vars['--color-background'], light.background);
  assert.equal(vars['--color-text-on-accent'], light.textOnAccent);
});

test('client refreshes once on 401 and retries, sharing one refresh between concurrent calls', async () => {
  let tokens: { accessToken: string; refreshToken: string } | null = { accessToken: 'old', refreshToken: 'r1' };
  let refreshCalls = 0;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const auth = (init?.headers as Record<string, string>)?.Authorization;
    if (url.endsWith('/v1/auth/refresh')) {
      refreshCalls++;
      return new Response(JSON.stringify({ accessToken: 'new', refreshToken: 'r2', user: {} }), { status: 200 });
    }
    if (auth === 'Bearer old') return new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'no' } }), { status: 401 });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const api = createApiClient({ baseUrl: 'http://x', fetchImpl, getTokens: () => tokens, setTokens: (t) => { tokens = t; } });
  const [a, b] = await Promise.all([api.request('GET', '/v1/me'), api.request('GET', '/v1/me/saved')]);
  assert.deepEqual(a, { ok: true });
  assert.deepEqual(b, { ok: true });
  assert.equal(refreshCalls, 1);
  assert.equal(tokens?.refreshToken, 'r2');
});

test('client maps error bodies to ApiError and signs out when refresh fails', async () => {
  let tokens: { accessToken: string; refreshToken: string } | null = { accessToken: 'old', refreshToken: 'r1' };
  let signedOut = false;
  const fetchImpl: typeof fetch = async (input) =>
    String(input).endsWith('/v1/auth/refresh')
      ? new Response('{}', { status: 401 })
      : new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'expired' } }), { status: 401 });
  const api = createApiClient({ baseUrl: 'http://x', fetchImpl, getTokens: () => tokens, setTokens: (t) => { tokens = t; }, onSignedOut: () => { signedOut = true; } });
  await assert.rejects(api.me.get(), (e: unknown) => e instanceof ApiError && e.status === 401 && e.code === 'unauthorized');
  assert.equal(tokens, null);
  assert.equal(signedOut, true);

  const invalid = createApiClient({ baseUrl: 'http://x', fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'validation_failed', message: 'bad', fields: { title: 'too short' } } }), { status: 400 }), getTokens: () => null, setTokens: () => {} });
  await assert.rejects(invalid.events.create({} as never), (e: unknown) => e instanceof ApiError && e.fields?.title === 'too short');
});

test('admin saves put the id in the path, never in the body', async () => {
  const sent: { method?: string; url: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    sent.push({ method: init?.method, url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response('{}', { status: 200 });
  };
  const api = createApiClient({ baseUrl: 'http://x', fetchImpl, getTokens: () => null, setTokens: () => {} });
  await api.admin.saveCity({ id: 'c1', name: 'Pune' });
  await api.admin.saveSource({ id: 's1', enabled: false });
  await api.admin.saveCollection({ id: 'k1', cityId: 'c1', title: 'Picks', status: 'draft', items: [] });
  await api.admin.saveSource({ kind: 'csv', name: 'New' });
  assert.deepEqual(sent.map((s) => `${s.method} ${s.url.replace('http://x', '')}`), [
    'PATCH /v1/admin/cities/c1', 'PATCH /v1/admin/sources/s1', 'PATCH /v1/admin/collections/k1', 'POST /v1/admin/sources',
  ]);
  assert.ok(sent.every((s) => !('id' in (s.body as object))));
});
