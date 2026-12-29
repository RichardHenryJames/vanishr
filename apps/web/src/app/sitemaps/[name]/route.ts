import { landingPaths } from '@/features/discovery/sitemap';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import { parseSitemapName, STATIC_PATHS, urlsetXml, xmlResponse } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const sitemap = parseSitemapName((await params).name);
  if (!sitemap) return new Response('Not found', { status: 404 });
  const site = serverEnv().siteUrl;
  if (sitemap.type === 'static') return xmlResponse(urlsetXml(site, STATIC_PATHS.map((path) => ({ path }))));
  if (sitemap.type === 'landing') {
    const paths = await landingPaths();
    if (!paths) return new Response('Temporarily unavailable', { status: 503, headers: { 'Retry-After': '600' } });
    return xmlResponse(urlsetXml(site, paths.map((path) => ({ path }))));
  }

  const result = await load(() => serverApi({ revalidate: 3600, tags: ['sitemap'] }).seo.sitemap(sitemap.type, sitemap.page));
  // An empty sitemap would tell crawlers the pages are gone; ask them to come back instead.
  if (!result.ok) return new Response('Temporarily unavailable', { status: 503, headers: { 'Retry-After': '600' } });
  return xmlResponse(urlsetXml(site, result.data.urls));
}
