/**
 * A tiny in-memory stand-in for the /v1 API, used only when a non-production build is made with EXPO_PUBLIC_API_URL=mock.
 * It lets the app be driven on an emulator before the real backend is reachable. Any 6-digit code except 000000 signs in.
 */
import type { GoingDay, Me, Visibility3 } from '@irl/shared';
import * as fx from './fixtures';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let user: Me = fx.me();
const going = new Map<string, Visibility3>();
const prefsState = {
  notifications: { follows: true, invites: true, plans: true, reminders: true, community: true, organizer: true, messages: true, going: true, email: false },
  units: 'metric' as const,
};

function reply(status: number, body?: unknown): Response {
  const text = body === undefined ? '' : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as Response;
}

const notFound = () => reply(404, { error: { code: 'not_found', message: 'Not found' } });
const page = <T>(items: T[]) => reply(200, { items, nextCursor: null });

function venueGoing(venueId: string) {
  const days: GoingDay[] = fx.goingDays().map((d) => {
    const visibility = going.get(`${venueId}:${d.date}`);
    return visibility ? { ...d, count: d.count + 1, mine: { date: d.date, window: null, note: null, visibility } } : d;
  });
  return { venueId, timezone: 'Asia/Kolkata', days };
}

function route(method: string, path: string, query: URLSearchParams, body: Record<string, unknown>): Response {
  const p = path.split('/').filter(Boolean).slice(1); // drop "v1"
  const [a, b, c, d] = p;
  if (a === 'meta') return reply(200, fx.meta);
  if (a === 'cities' && !b) return reply(200, fx.cities);
  if (a === 'cities' && c === 'waitlist') return reply(204);
  if (a === 'cities' && c === 'home') return reply(200, fx.homeFeed(b!));
  if (a === 'cities' && (c === 'events' || c === 'venues' || c === 'communities')) {
    const list: { slug: string }[] = c === 'events' ? fx.events : c === 'venues' ? fx.venues : fx.communities;
    const found = list.find((x) => x.slug === d);
    return found ? reply(200, detail(c, found)) : notFound();
  }
  if (a === 'auth') {
    if (b === 'email' && c === 'start') return reply(202);
    if (b === 'email' && c === 'verify' && body.code === '000000') return reply(422, { error: { code: 'validation_failed', message: 'That code is wrong.' } });
    if (b === 'logout') return reply(204);
    return reply(200, { accessToken: 'mock-access', accessTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(), refreshToken: 'mock-refresh', user, isNewUser: false });
  }
  if (a === 'me') {
    if (!b && method === 'PATCH') user = { ...user, ...(body as Partial<Me>), profile: { ...user.profile, ...(body as Partial<Me['profile']>) } };
    if (!b && method === 'DELETE') return reply(204);
    if (!b) return reply(200, user);
    if (b === 'interests') return reply(200, (user = { ...user, interestIds: body.interestIds as string[] }));
    if (b === 'preferences') {
      if (method === 'PUT') Object.assign(prefsState, body);
      return reply(200, prefsState);
    }
    if (b === 'export') return reply(200, { profile: user });
    if (b === 'push-tokens') return reply(204);
    return page([]);
  }
  if (a === 'events') {
    if (!b) {
      const category = query.get('category');
      return page(fx.events.filter((e) => !category || e.category.id === category));
    }
    const found = fx.events.find((e) => e.id === b);
    if (!found) return notFound();
    return method === 'GET' && !c ? reply(200, detail('events', found)) : reply(204);
  }
  if (a === 'venues' && c === 'going') {
    if (method === 'PUT') going.set(`${b}:${body.date as string}`, (body.visibility as Visibility3) ?? 'followers');
    if (method === 'DELETE') going.delete(`${b}:${query.get('date')}`);
    return reply(200, venueGoing(b!));
  }
  if (a === 'notifications') {
    if (b === 'unread-count') return reply(200, { count: fx.notifications.filter((n) => !n.readAt).length });
    if (b === 'read') return reply(204);
    return page(fx.notifications);
  }
  if (a === 'analytics') return reply(202);
  return notFound();
}

function detail(kind: string, item: object): object {
  if (kind === 'events') {
    const e = item as (typeof fx.events)[number];
    return { ...e, description: 'A relaxed evening with good people. Sample content.', address: e.venue?.name ?? null, images: [], categories: [e.category], bookingUrl: null, visibility: 'public', venueDetail: fx.venues.find((v) => v.id === e.venue?.id) ?? null, commentCount: 0, shareCount: 0, source: null, lastVerifiedAt: null, cancelledReason: null, shareUrl: '', canEdit: false, createdAt: e.startsAt, updatedAt: e.startsAt, conversationId: null };
  }
  if (kind === 'venues') {
    const v = item as (typeof fx.venues)[number];
    return { ...v, description: 'Sample place.', images: [], website: null, instagramHandle: null, openingHours: null, organizers: [], upcoming: fx.events.filter((e) => e.venue?.id === v.id), canEdit: false };
  }
  return { ...item, owner: fx.people[0], moderators: [], upcoming: [], shareUrl: '', canEdit: false, canModerate: false, conversationId: null, createdAt: new Date().toISOString() };
}

export const mockFetch = async (input: string, init: { method?: string; body?: unknown } = {}): Promise<Response> => {
  await delay(250);
  const [rawPath = '', rawQuery = ''] = String(input).replace(/^https?:\/\/[^/]+/, '').split('?');
  let body: Record<string, unknown> = {};
  if (typeof init.body === 'string') {
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }
  return route((init.method ?? 'GET').toUpperCase(), rawPath, new URLSearchParams(rawQuery), body);
};
