import type { TargetRef } from '@irl/shared';

/**
 * Maps every way into the app (https App Links on the IRL web host, irlaround:// links, notification targets) to a route.
 * Public web paths: /:city/events|venues|communities/:slug, /collections/:id, /p/:token, /u/:username, /o/:slug. App routes
 * (/plan/:id, /inbox/:id, /event/:city/:slug ...) are accepted too. The root becomes "/" so the index route decides where
 * to go. Unknown input returns null.
 */
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_.~-]{0,199}$/;
const COLLECTION: Record<string, string> = { events: 'event', venues: 'venue', communities: 'community' };
const SHORT = new Set(['p', 'u', 'o', 'plan', 'inbox']);
const APP_DETAIL = new Set(['event', 'venue', 'community']);
const APP_PATHS = new Set(['home', 'explore', 'activity', 'profile', 'search', 'map', 'hangouts', 'plans', 'communities', 'inbox', 'settings', 'settings/about']);

export function parseLink(input: string, opts: { webHost?: string } = {}): string | null {
  const raw = input.trim();
  if (!raw) return null;
  let path: string;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(raw)?.[1]?.toLowerCase();
  if (!scheme) {
    path = raw;
  } else if (scheme === 'irlaround') {
    // Custom scheme: everything after the colon is the path ("irlaround://blr/events/x" has the city where a host would be).
    path = raw.slice(scheme.length + 1);
  } else if (scheme === 'https') {
    const match = /^https:\/\/([^/?#]*)([^?#]*)/i.exec(raw);
    const host = match?.[1]?.toLowerCase();
    if (!opts.webHost || host !== opts.webHost.toLowerCase()) return null;
    path = match?.[2] ?? '';
  } else {
    return null;
  }

  const segments: string[] = [];
  for (const part of path.split(/[?#]/)[0]!.split('/')) {
    if (!part) continue;
    let value: string;
    try {
      value = decodeURIComponent(part);
    } catch {
      return null;
    }
    if (!SEGMENT.test(value)) return null;
    segments.push(value);
  }

  const [first = '', second = '', third = ''] = segments.map(encodeURIComponent);
  if (segments.length === 0) return '/';
  if (APP_PATHS.has(segments.join('/'))) return `/${segments.join('/')}`;
  if (segments.length === 2 && SHORT.has(segments[0]!)) return `/${first}/${second}`;
  if (segments.length === 2 && (segments[0] === 'collections' || segments[0] === 'collection')) return `/collection/${second}`;
  if (segments.length === 3 && APP_DETAIL.has(segments[0]!)) return `/${first}/${second}/${third}`;
  if (segments.length === 3 && COLLECTION[segments[1]!]) return `/${COLLECTION[segments[1]!]}/${first}/${third}`;
  return null;
}

/** Where tapping a notification or activity row goes. Targets without a screen yet land on Activity. */
export function routeForTarget(target: Partial<TargetRef> | null | undefined): string {
  if (!target) return '/activity';
  const { kind, id, citySlug, slug, username } = target;
  const seg = (v: string) => encodeURIComponent(v);
  if (kind === 'event' && citySlug && slug) return `/event/${seg(citySlug)}/${seg(slug)}`;
  if (kind === 'venue' && citySlug && slug) return `/venue/${seg(citySlug)}/${seg(slug)}`;
  if (kind === 'community' && citySlug && slug) return `/community/${seg(citySlug)}/${seg(slug)}`;
  if (kind === 'user' && username) return `/u/${seg(username)}`;
  if (kind === 'organizer' && slug) return `/o/${seg(slug)}`;
  if (kind === 'plan' && id) return `/plan/${seg(id)}`;
  if (kind === 'conversation' && id) return `/inbox/${seg(id)}`;
  return '/activity';
}

/**
 * Reads the target out of a push notification. The server may send it as an object or as a JSON string, at the top level of
 * the data or inside a `body` JSON (the Expo convention).
 */
export function targetFromPush(data: unknown): Partial<TargetRef> | null {
  const parse = (v: unknown): Record<string, unknown> | null => {
    if (typeof v === 'string') {
      try {
        const parsed: unknown = JSON.parse(v);
        return parse(parsed);
      } catch {
        return null;
      }
    }
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  };
  const root = parse(data);
  if (!root) return null;
  const target = parse(root.target) ?? parse(parse(root.body)?.target);
  return target && typeof target.kind === 'string' ? (target as Partial<TargetRef>) : null;
}
