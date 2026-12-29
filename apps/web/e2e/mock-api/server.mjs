/**
 * A small, in-memory stand-in for the IRL Around API (docs/irl/API.md) for local development, Playwright and Lighthouse.
 * It implements only what the web app calls. Data comes from `src/fixtures` (Node strips the types); nothing is persisted.
 *
 *   node e2e/mock-api/server.mjs            # http://localhost:4010
 *   sign in with any email and the code 123456 (an address starting with "new" is a first-time user)
 *
 * Test hooks: POST /__reset restores the initial state; POST /__fail {"match":"/going","times":1} fails matching writes.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { artSvg, createFixtures, INTERESTS, META } from '../../src/fixtures/index.ts';

const PORT = Number(process.env.MOCK_PORT ?? 4010);
const BASE = `http://localhost:${PORT}`;
const CODE = '123456';
const ACCESS_SECONDS = 900;

let state;

function reset() {
  const fx = createFixtures({ imageUrl: (style, seed) => `${BASE}/img/${style}/${encodeURIComponent(seed)}.svg` });
  state = {
    fx,
    users: new Map(),
    sessions: new Map(),
    saved: new Set(),
    attendance: new Map(),
    going: new Map(),
    read: new Set(),
    failures: [],
    analytics: 0,
  };
}
reset();

const cityOf = (id) => META.cities.find((c) => c.id === id);

function userFor(email, adultConfirmed) {
  let user = state.users.get(email);
  if (!user) {
    const isNew = email.startsWith('new');
    const base = structuredClone(state.fx.me);
    user = {
      me: {
        ...base,
        email,
        ...(isNew ? { id: randomUUID(), displayName: 'New Friend', username: 'newfriend', onboardingDone: false, interestIds: [], cityId: null, citySlug: null } : {}),
        adultConfirmed: isNew ? Boolean(adultConfirmed) : true,
      },
      preferences: structuredClone(state.fx.preferences),
      isNew,
    };
    state.users.set(email, user);
  }
  return user;
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function issue(email) {
  const exp = Math.floor(Date.now() / 1000) + ACCESS_SECONDS;
  const accessToken = `${encode({ alg: 'none' })}.${encode({ sub: email, exp, jti: randomUUID() })}.mock`;
  const refreshToken = `rt_${randomUUID()}`;
  state.sessions.set(refreshToken, email);
  return { accessToken, accessTokenExpiresAt: new Date(exp * 1000).toISOString(), refreshToken };
}

function authResult(email, adultConfirmed) {
  const user = userFor(email, adultConfirmed);
  const isNewUser = user.isNew;
  user.isNew = false;
  return { ...issue(email), user: user.me, isNewUser };
}

function viewerOf(req) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) return null;
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    if (claims.exp * 1000 < Date.now()) return undefined;
    return userFor(claims.sub);
  } catch {
    return undefined;
  }
}

const page = (items, query) => {
  const limit = Number(query.get('limit') ?? 20);
  const offset = Number(query.get('cursor') ?? 0);
  const next = offset + limit;
  return { items: items.slice(offset, next), nextCursor: next < items.length ? String(next) : null };
};

const decorateEvent = (event, viewer) => {
  if (!viewer) return event;
  const saved = state.saved.has(event.id);
  const status = state.attendance.get(event.id) ?? null;
  return {
    ...event,
    saveCount: event.saveCount + (saved ? 1 : 0),
    goingCount: event.goingCount + (status === 'going' ? 1 : 0),
    interestedCount: event.interestedCount + (status === 'interested' ? 1 : 0),
    me: { saved, attendance: status },
  };
};

const matches = (text, q) => !q || text.toLowerCase().includes(q.toLowerCase());

function listEvents(query, viewer) {
  const city = query.get('city');
  const q = query.get('q');
  const category = query.get('category');
  const venueId = query.get('venueId');
  const when = query.get('when');
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return state.fx.events
    .filter((e) => e.status === 'published')
    .filter((e) => !city || e.citySlug === city)
    .filter((e) => matches(`${e.title} ${e.venue?.name ?? ''}`, q))
    .filter((e) => !category || e.category.id === category)
    .filter((e) => !venueId || e.venue?.id === venueId)
    .filter((e) => query.get('free') !== 'true' || e.price.isFree)
    .filter((e) => {
      if (!when) return true;
      if (!e.startsAt) return false;
      const date = new Date(e.startsAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      if (when === 'today') return date === day(0);
      if (when === 'tomorrow') return date === day(1);
      if (when === 'week') return date <= day(7);
      const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
      return date <= day(8) && (weekday === 0 || weekday === 6);
    })
    .map((e) => decorateEvent(e, viewer));
}

function listHangouts(query) {
  const city = query.get('city');
  const sort = query.get('sort') ?? 'popular';
  const items = state.fx.hangouts
    .filter((h) => !city || h.citySlug === city)
    .filter((h) => matches(`${h.name} ${h.locality ?? ''}`, query.get('q')))
    .filter((h) => !query.get('type') || h.venueType === query.get('type'))
    .filter((h) => !query.get('category') || h.categoryIds.includes(query.get('category')));
  return [...items].sort((a, b) => (sort === 'going' ? b.going.friends.count - a.going.friends.count : 0) || b.going.count - a.going.count);
}

function goingFor(venueId, query, viewer) {
  const from = query.get('from') ?? undefined;
  const days = Number(query.get('days') ?? 14);
  const base = state.fx.goingFor(venueId, from, days, viewer ? 'me' : 'anonymous');
  if (!viewer) return base;
  const mine = state.going.get(`${viewer.me.email}:${venueId}`) ?? new Map();
  return {
    ...base,
    days: base.days.map((day) => {
      const entry = mine.get(day.date);
      if (!entry) return day;
      const { id, username, displayName, avatar } = viewer.me;
      return { ...day, mine: entry, count: day.count + 1, people: entry.visibility === 'public' ? [{ id, username, displayName, avatar }, ...day.people] : day.people };
    }),
  };
}

const allVenues = () => Object.values(state.fx.venues);

function goingPlans(viewer) {
  const plans = [];
  for (const venue of allVenues()) {
    for (const entry of state.going.get(`${viewer.me.email}:${venue.id}`)?.values() ?? []) {
      plans.push({ venue, entry, overlap: { count: 0, sample: [] } });
    }
  }
  return plans.sort((a, b) => a.entry.date.localeCompare(b.entry.date));
}

function search(query) {
  const q = query.get('q') ?? '';
  return {
    query: q,
    events: listEvents(new URLSearchParams({ q }), null).slice(0, 8),
    venues: allVenues().filter((v) => matches(`${v.name} ${v.locality}`, q)).slice(0, 8),
    communities: state.fx.communities.filter((c) => matches(c.name, q)),
    users: Object.values(state.fx.users).filter((u) => matches(`${u.displayName} ${u.username}`, q)),
    organizers: [],
    locations: [],
  };
}

const notifications = () => state.fx.notifications.map((n) => (state.read.has(n.id) ? { ...n, readAt: new Date().toISOString() } : n));

class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.body = { error: { code, message, ...(fields ? { fields } : {}) } };
  }
}

const notFound = () => new HttpError(404, 'not_found', 'Not found.');
const need = (value) => {
  if (!value) throw notFound();
  return value;
};

/** [method, pattern, handler(ctx), needsUser] */
const routes = [
  ['GET', '/v1/meta', () => META],
  ['GET', '/v1/cities', () => META.cities],
  ['POST', '/v1/cities/:slug/waitlist', () => undefined],
  ['GET', '/v1/cities/:city/home', ({ params, viewer }) => {
    const feed = state.fx.home(params.city, Boolean(viewer));
    return { ...feed, sections: feed.sections.map((s) => (s.kind === 'events' ? { ...s, items: s.items.map((e) => decorateEvent(e, viewer)) } : s)) };
  }],
  ['GET', '/v1/cities/:city/events/:slug', ({ params, viewer }) => {
    const event = need(state.fx.events.find((e) => e.citySlug === params.city && e.slug === params.slug));
    return decorateEvent(state.fx.toDetail(event), viewer);
  }],
  ['GET', '/v1/cities/:city/venues/:slug', ({ params }) => state.fx.toVenueDetail(need(allVenues().find((v) => v.citySlug === params.city && v.slug === params.slug)))],
  ['GET', '/v1/events', ({ query, viewer }) => page(listEvents(query, viewer), query)],
  ['GET', '/v1/events/:id', ({ params, viewer }) => decorateEvent(state.fx.toDetail(need(state.fx.events.find((e) => e.id === params.id))), viewer)],
  ['GET', '/v1/events/:id/similar', ({ params, viewer }) => {
    const event = need(state.fx.events.find((e) => e.id === params.id));
    const others = state.fx.events.filter((e) => e.id !== event.id && e.status === 'published');
    return [...others.filter((e) => e.category.id === event.category.id), ...others.filter((e) => e.category.id !== event.category.id)].slice(0, 4).map((e) => decorateEvent(e, viewer));
  }],
  ['PUT', '/v1/events/:id/save', ({ params }) => void state.saved.add(params.id), true],
  ['DELETE', '/v1/events/:id/save', ({ params }) => void state.saved.delete(params.id), true],
  ['PUT', '/v1/events/:id/attendance', ({ params, body }) => void state.attendance.set(params.id, body.status), true],
  ['DELETE', '/v1/events/:id/attendance', ({ params }) => void state.attendance.delete(params.id), true],
  ['POST', '/v1/events/:id/share', ({ params }) => ({ url: `http://localhost:3000/e/${params.id}` })],
  ['GET', '/v1/venues', ({ query }) => page(allVenues().filter((v) => (!query.get('city') || v.citySlug === query.get('city')) && matches(v.name, query.get('q'))), query)],
  ['GET', '/v1/venues/:id', ({ params }) => state.fx.toVenueDetail(need(allVenues().find((v) => v.id === params.id)))],
  ['GET', '/v1/venues/:id/going', ({ params, query, viewer }) => goingFor(params.id, query, viewer)],
  ['PUT', '/v1/venues/:id/going', ({ params, body, viewer }) => {
    const key = `${viewer.me.email}:${params.id}`;
    const entries = state.going.get(key) ?? new Map();
    entries.set(body.date, { date: body.date, window: body.window ?? null, visibility: body.visibility ?? viewer.me.profile.goingVisibility, note: body.note ?? null });
    state.going.set(key, entries);
    return goingFor(params.id, new URLSearchParams(), viewer);
  }, true],
  ['DELETE', '/v1/venues/:id/going', ({ params, query, viewer }) => {
    state.going.get(`${viewer.me.email}:${params.id}`)?.delete(query.get('date'));
    return goingFor(params.id, new URLSearchParams(), viewer);
  }, true],
  ['GET', '/v1/hangouts', ({ query }) => page(listHangouts(query), query)],
  ['GET', '/v1/search', ({ query }) => search(query)],
  ['GET', '/v1/search/suggest', ({ query }) => {
    const results = search(query);
    return [
      ...results.events.slice(0, 4).map((e) => ({ type: 'event', label: e.title, sublabel: e.venue?.name ?? null, path: `/${e.citySlug}/events/${e.slug}` })),
      ...results.venues.slice(0, 4).map((v) => ({ type: 'venue', label: v.name, sublabel: v.locality, path: `/${v.citySlug}/venues/${v.slug}` })),
    ];
  }],
  ['POST', '/v1/auth/email/start', ({ body }) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email ?? '')) throw new HttpError(400, 'validation_failed', 'Enter a valid email.', { email: 'Enter a valid email.' });
    return undefined;
  }],
  ['POST', '/v1/auth/email/verify', ({ body }) => {
    if (body.code !== CODE) throw new HttpError(400, 'validation_failed', 'That code is not right.', { code: 'That code is not right.' });
    return authResult(body.email.toLowerCase(), body.adultConfirmed);
  }],
  ['POST', '/v1/auth/google', ({ body }) => authResult('google.user@example.com', body.adultConfirmed)],
  ['POST', '/v1/auth/apple', ({ body }) => authResult('apple.user@example.com', body.adultConfirmed)],
  ['POST', '/v1/auth/refresh', ({ body }) => {
    const email = state.sessions.get(body.refreshToken);
    if (!email) throw new HttpError(401, 'unauthorized', 'Signed out.');
    state.sessions.delete(body.refreshToken);
    return authResult(email);
  }],
  ['POST', '/v1/auth/logout', ({ body }) => void state.sessions.delete(body.refreshToken)],
  ['GET', '/v1/me', ({ viewer }) => viewer.me, true],
  ['PATCH', '/v1/me', ({ body, viewer }) => {
    const me = viewer.me;
    for (const [key, value] of Object.entries(body)) {
      if (['bio', 'website', 'instagramHandle', 'visibility', 'activityVisibility', 'goingVisibility', 'showAttended'].includes(key)) me.profile[key] = value;
      else if (['displayName', 'username', 'locale', 'onboardingDone', 'cityId'].includes(key)) me[key] = value;
    }
    if (body.cityId) me.citySlug = cityOf(body.cityId)?.slug ?? null;
    return me;
  }, true],
  ['DELETE', '/v1/me', ({ viewer }) => void state.users.delete(viewer.me.email), true],
  ['PUT', '/v1/me/interests', ({ body, viewer }) => {
    viewer.me.interestIds = body.interestIds.filter((id) => INTERESTS.some((i) => i.id === id));
    return viewer.me;
  }, true],
  ['GET', '/v1/me/preferences', ({ viewer }) => viewer.preferences, true],
  ['PUT', '/v1/me/preferences', ({ body, viewer }) => (viewer.preferences = body), true],
  ['GET', '/v1/me/export', ({ viewer }) => ({ exportedAt: new Date().toISOString(), profile: viewer.me }), true],
  ['GET', '/v1/me/going', ({ query, viewer }) => page(goingPlans(viewer), query), true],
  ['GET', '/v1/me/saved', ({ query, viewer }) => page(state.fx.events.filter((e) => state.saved.has(e.id)).map((e) => decorateEvent(e, viewer)), query), true],
  ['GET', '/v1/me/referral', ({ viewer }) => ({ code: viewer.me.referralCode, link: `http://localhost:3000/sign-in?ref=${viewer.me.referralCode}`, signups: 3, activated: 1 }), true],
  ['GET', '/v1/notifications', ({ query }) => page(notifications().filter((n) => query.get('unread') !== 'true' || !n.readAt), query), true],
  ['GET', '/v1/notifications/unread-count', () => ({ count: notifications().filter((n) => !n.readAt).length }), true],
  ['POST', '/v1/notifications/read', ({ body }) => {
    for (const n of state.fx.notifications) if (body.all || body.ids?.includes(n.id)) state.read.add(n.id);
  }, true],
  ['POST', '/v1/analytics/events', ({ body }) => void (state.analytics += body.events?.length ?? 0)],
  ['GET', '/v1/seo/sitemap', ({ query }) => {
    const type = query.get('type');
    const events = state.fx.events.filter((e) => e.confidence === 'confirmed' && e.status === 'published').map((e) => `/${e.citySlug}/events/${e.slug}`);
    const venues = allVenues().filter((v) => v.confidence === 'confirmed').map((v) => `/${v.citySlug}/venues/${v.slug}`);
    const paths = type === 'events' ? events : type === 'venues' ? venues : [];
    return { urls: paths.map((path) => ({ path, lastModified: new Date().toISOString() })), hasMore: false };
  }],
].map(([method, pattern, handler, needsUser]) => ({
  method,
  regex: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
  handler,
  needsUser,
}));

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type,accept-language,idempotency-key');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  const send = (status, body, type = 'application/json') => {
    if (body === undefined) {
      res.writeHead(status === 200 ? 204 : status).end();
      return;
    }
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': type === 'application/json' ? 'no-store' : 'public, max-age=3600' });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };

  try {
    if (req.method === 'OPTIONS') return send(204);
    if (url.pathname === '/__health') return send(200, { ok: true, analytics: state.analytics });
    if (url.pathname === '/__reset' && req.method === 'POST') {
      reset();
      return send(204);
    }
    if (url.pathname === '/__fail' && req.method === 'POST') {
      const { match, times = 1 } = await readBody(req);
      state.failures.push({ match, times });
      return send(204);
    }
    const art = /^\/img\/(\w+)\/([^/]+)\.svg$/.exec(url.pathname);
    if (art) return send(200, artSvg(art[1], decodeURIComponent(art[2])), 'image/svg+xml');

    if (req.method !== 'GET') {
      const failure = state.failures.find((f) => f.times > 0 && url.pathname.includes(f.match));
      if (failure) {
        failure.times--;
        throw new HttpError(500, 'internal', 'Injected failure.');
      }
    }
    for (const route of routes) {
      const hit = route.method === req.method && route.regex.exec(url.pathname);
      if (!hit) continue;
      const viewer = viewerOf(req);
      if (viewer === undefined || (route.needsUser && !viewer)) throw new HttpError(401, 'unauthorized', 'Sign in to continue.');
      const body = req.method === 'GET' ? {} : await readBody(req);
      return send(200, await route.handler({ params: { ...hit.groups }, query: url.searchParams, body, viewer }));
    }
    throw notFound();
  } catch (error) {
    if (error instanceof HttpError) return send(error.status, error.body);
    console.error(error);
    return send(500, { error: { code: 'internal', message: 'Mock API error.' } });
  }
});

server.listen(PORT, () => console.log(`IRL mock API on ${BASE} (sign-in code ${CODE})`));
