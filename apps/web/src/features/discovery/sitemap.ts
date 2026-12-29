import 'server-only';
import { load, serverApi } from '@/lib/api/server';
import { MIN_COLLECTION_ITEMS } from './collection/rules';
import { MAIN_PLACE_TYPES } from './content/names';

const MIN_PLACES = 4;

/**
 * City lists, place-type pages, category pages and curated lists that have something on them, for every live city. Requests are
 * cached for an hour, and a page that would be thin (noindex) is left out.
 */
export async function landingPaths(): Promise<string[] | null> {
  const api = serverApi({ revalidate: 3600, tags: ['sitemap'] });
  const meta = await load(() => api.meta.get());
  if (!meta.ok) return null;
  const paths: string[] = [];
  for (const city of meta.data.cities.filter((c) => c.status === 'live')) {
    paths.push(`/${city.slug}/events`, `/${city.slug}/places`);
    const types = await Promise.all(
      MAIN_PLACE_TYPES.map(async (type) => {
        const result = await load(() => api.hangouts.list({ city: city.slug, type, limit: 1 }));
        return result.ok && result.data.items.length > 0 ? `/${city.slug}/places?type=${type}` : null;
      }),
    );
    const categories = await Promise.all(
      meta.data.categories.map(async (category) => {
        const places = await load(() => api.hangouts.list({ city: city.slug, category: category.id, limit: MIN_PLACES }));
        if (places.ok && places.data.items.length >= MIN_PLACES) return `/${city.slug}/events/c/${category.id}`;
        const events = await load(() => api.events.list({ city: city.slug, category: category.id, limit: 1 }));
        return events.ok && events.data.items.length > 0 ? `/${city.slug}/events/c/${category.id}` : null;
      }),
    );
    const feed = await load(() => api.home(city.slug));
    const lists = feed.ok ? feed.data.sections.flatMap((s) => (s.kind === 'collections' ? s.items : [])) : [];
    const collections = await Promise.all(
      lists.map(async (list) => {
        const result = await load(() => api.collections.get(list.id));
        return result.ok && result.data.items.length >= MIN_COLLECTION_ITEMS ? `/collections/${list.id}` : null;
      }),
    );
    paths.push(...[...types, ...categories, ...collections].filter((p) => p !== null));
  }
  return paths;
}
