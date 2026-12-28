import type { Lang } from '@irl/shared';

/** Names of the cookies the web app sets. `irl_rt` and `irl_at` are httpOnly; `irl_s` is a non-secret flag; the rest are preferences. */
export const COOKIE = {
  lang: 'irl_lang',
  theme: 'irl_theme',
  city: 'irl_city',
  refresh: 'irl_rt',
  access: 'irl_at',
  hint: 'irl_s',
} as const;

export const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
export const REFRESH_COOKIE_SECONDS = 60 * 60 * 24 * 60;

export const THEMES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEMES)[number];

export const DEFAULT_CITY_SLUG = 'blr';

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

const CITY_SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/;
export function isCitySlug(value: unknown): value is string {
  return typeof value === 'string' && CITY_SLUG.test(value);
}

/** Writes a preference cookie from the browser. Never use for credentials. */
export function writePreferenceCookie(name: string, value: string, maxAgeSeconds = ONE_YEAR_SECONDS): void {
  if (typeof document === 'undefined') return;
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
}

export type { Lang };
