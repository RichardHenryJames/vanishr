import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';
import { enabledSitemapTypes, MAX_SITEMAP_PAGES, sitemapIndexXml, xmlResponse } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

/** Sitemap index. The API reports only `hasMore`, so pages are walked (cached for an hour) until the last one. */
export async function GET() {
  const api = serverApi({ revalidate: 3600, tags: ['sitemap'] });
  const names = ['static', 'landing-1'];
  for (const type of enabledSitemapTypes()) {
    names.push(`${type}-1`);
    for (let page = 1; page < MAX_SITEMAP_PAGES; page++) {
      const result = await load(() => api.seo.sitemap(type, page));
      if (!result.ok || !result.data.hasMore) break;
      names.push(`${type}-${page + 1}`);
    }
  }
  return xmlResponse(sitemapIndexXml(serverEnv().siteUrl, names));
}
