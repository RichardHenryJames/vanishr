import { AVAILABLE } from '@/lib/routes';

export const SITEMAP_TYPES = ['cities', 'events', 'venues', 'communities'] as const;
export type SitemapType = (typeof SITEMAP_TYPES)[number];

/** Upper bound on pages walked per type (5,000 URLs each, see API.md). */
export const MAX_SITEMAP_PAGES = 20;

/** Pages that exist without any data. City, category and place-type pages are listed in `landing-1.xml`. */
export const STATIC_PATHS = ['/', '/explore', '/map', '/search', '/privacy', '/terms', '/community-guidelines', '/child-safety', '/delete-account', '/support', '/credits'];

/** Only types whose pages exist: a sitemap must never list URLs that answer 404. */
export function enabledSitemapTypes(): SitemapType[] {
  const built: Record<SitemapType, boolean> = { cities: true, events: AVAILABLE.event, venues: AVAILABLE.venue, communities: AVAILABLE.community };
  return SITEMAP_TYPES.filter((type) => built[type]);
}

export function parseSitemapName(file: string): { type: 'static' } | { type: 'landing' } | { type: SitemapType; page: number } | null {
  if (file === 'static.xml') return { type: 'static' };
  if (file === 'landing-1.xml') return { type: 'landing' };
  const match = /^(cities|events|venues|communities)-([1-9]\d?)\.xml$/.exec(file);
  if (!match) return null;
  const type = match[1] as SitemapType;
  const page = Number(match[2]);
  return enabledSitemapTypes().includes(type) && page <= MAX_SITEMAP_PAGES ? { type, page } : null;
}

const XML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
export const escapeXml = (value: string) => value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char]!);

/** Absolute URL for a site-relative path, or null for anything that would leave the site. */
export function siteLocation(siteUrl: string, path: string): string | null {
  if (!path.startsWith('/')) return null;
  const url = new URL(path, siteUrl);
  return url.origin === new URL(siteUrl).origin ? url.toString() : null;
}

export function urlsetXml(siteUrl: string, entries: { path: string; lastModified?: string }[]): string {
  const rows = entries.flatMap(({ path, lastModified }) => {
    const loc = siteLocation(siteUrl, path);
    if (!loc) return [];
    const lastmod = lastModified && !Number.isNaN(Date.parse(lastModified)) ? `<lastmod>${new Date(lastModified).toISOString()}</lastmod>` : '';
    return [`<url><loc>${escapeXml(loc)}</loc>${lastmod}</url>`];
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join('')}</urlset>`;
}

export function sitemapIndexXml(siteUrl: string, names: string[]): string {
  const rows = names.map((name) => `<sitemap><loc>${escapeXml(new URL(`/sitemaps/${name}.xml`, siteUrl).toString())}</loc></sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join('')}</sitemapindex>`;
}

export function xmlResponse(body: string): Response {
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
