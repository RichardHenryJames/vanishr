import { formatEventWhen } from '@irl/shared';
import { en } from '@/i18n/messages/en';
import { load, serverApi } from '@/lib/api/server';
import { getMeta } from '@/lib/city';
import { inlineImage, renderOg } from '@/lib/og';

export const dynamic = 'force-dynamic';

/** Anonymous on purpose: a preview card must never show anything a signed-out visitor cannot see. */
export async function GET(_request: Request, { params }: { params: Promise<{ city: string; slug: string }> }) {
  const { city, slug } = await params;
  const result = await load(() => serverApi({ revalidate: 300 }).events.bySlug(city, slug));
  if (!result.ok) return new Response('Not available', { status: result.notFound ? 404 : 503 });
  const event = result.data;
  const { meta } = await getMeta();
  const cityName = meta.cities.find((c) => c.slug === event.citySlug)?.name ?? event.citySlug;
  const place = event.venue?.name ?? event.locationName;

  return renderOg({
    kicker: event.status === 'cancelled' ? en.badge.cancelled : event.category.name,
    title: event.title,
    lines: [formatEventWhen(event.startsAt, event.timezone), [place, cityName].filter(Boolean).join(', ')],
    badge: event.confidence === 'demo' ? en.badge.sample : event.confidence === 'suggestion' ? en.badge.suggestion : null,
    // A shared image cannot link to a credit, so an exact photo carries its own; stand-ins are left out.
    image: await inlineImage(event.cover?.representative ? undefined : event.cover?.urls.lg),
    attribution: event.cover?.representative ? null : event.cover?.attribution,
    color: event.category.color,
  });
}
