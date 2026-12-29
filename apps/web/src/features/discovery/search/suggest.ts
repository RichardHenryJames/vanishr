import type { Suggestion } from '@irl/shared';
import { AVAILABLE } from '@/lib/routes';

export function searchHref(query: string): string {
  return `/search?q=${encodeURIComponent(query.trim())}`;
}

const PAGES = [
  /^\/search(\?.*)?$/,
  /^\/explore(\?.*)?$/,
  /^\/[a-z0-9-]+\/(events|venues)(\?.*)?$/i,
  /^\/events(\?.*)?$/,
  /^\/[a-z0-9-]+\/(events|venues)\/[a-z0-9-]+$/i,
];

/** Where a suggestion leads. Only pages that exist are linked; anything else becomes a search. */
export function suggestionHref(s: Pick<Suggestion, 'path' | 'label'>): string {
  const path = s.path;
  if (path && PAGES.some((p) => p.test(path))) return path;
  if (path && AVAILABLE.community && /^\/[a-z0-9-]+\/communities\/[a-z0-9-]+$/i.test(path)) return path;
  return searchHref(s.label);
}
