import { en } from '@/i18n/messages/en';
import { load, serverApi } from '@/lib/api/server';
import { getMeta } from '@/lib/city';
import { inlineImage, renderOg } from '@/lib/og';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ city: string; slug: string }> }) {
  const { city, slug } = await params;
  const result = await load(() => serverApi({ revalidate: 300 }).venues.bySlug(city, slug));
  if (!result.ok) return new Response('Not available', { status: result.notFound ? 404 : 503 });
  const venue = result.data;
  const { meta } = await getMeta();
  const cityName = meta.cities.find((c) => c.slug === venue.citySlug)?.name ?? venue.citySlug;
  const type = meta.venueTypes.find((v) => v.id === venue.venueType);
  const category = meta.categories.find((c) => c.id === (type?.categoryId ?? venue.categoryIds[0]));

  return renderOg({
    kicker: type?.names.en ?? en.app.name,
    title: venue.name,
    lines: [[venue.locality, cityName].filter(Boolean).join(', '), en.going.subtitle],
    badge: venue.confidence === 'demo' ? en.badge.sample : null,
    // A shared image cannot link to a credit, so an exact photo carries its own; stand-ins are left out.
    image: await inlineImage(venue.cover?.representative ? undefined : venue.cover?.urls.lg),
    color: category?.color,
    attribution: venue.cover?.representative ? null : venue.cover?.attribution,
  });
}
