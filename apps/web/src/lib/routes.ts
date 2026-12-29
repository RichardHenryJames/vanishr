import { communityPath, eventPath, organizerPath, planSharePath, userPath, venuePath } from '@irl/shared';

/**
 * Which detail pages exist. Cards render as plain (non-link) content for pages that are not built, so the product never shows
 * a link that ends in a 404.
 */
export const AVAILABLE = {
  event: true,
  venue: true,
  community: true,
  plan: true,
  user: true,
  organizer: true,
} as const;

export const routes = {
  event: (citySlug: string, slug: string) => (AVAILABLE.event ? eventPath(citySlug, slug) : null),
  venue: (citySlug: string, slug: string) => (AVAILABLE.venue ? venuePath(citySlug, slug) : null),
  community: (citySlug: string, slug: string) => (AVAILABLE.community ? communityPath(citySlug, slug) : null),
  plan: (id: string) => (AVAILABLE.plan ? `/plans/${id}` : null),
  user: (username: string) => (AVAILABLE.user ? userPath(username) : null),
  organizer: (slug: string) => (AVAILABLE.organizer ? organizerPath(slug) : null),
  planShare: (token: string) => planSharePath(token),
};

/** Top-level destinations of the app shell. */
export const NAV = {
  home: '/',
  explore: '/explore',
  create: '/create',
  activity: '/activity',
  profile: '/profile',
  settings: '/settings',
  signIn: '/sign-in',
  plans: '/plans',
  communities: '/communities',
  inbox: '/inbox',
  organizer: '/organizer',
  admin: '/admin',
} as const;

export function isActiveRoute(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
