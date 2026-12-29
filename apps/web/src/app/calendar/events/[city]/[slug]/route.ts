import { buildIcs } from '@/features/discovery/event/ics';
import { load, serverApi } from '@/lib/api/server';
import { serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** "Add to calendar" download for a public event. */
export async function GET(_request: Request, { params }: { params: Promise<{ city: string; slug: string }> }) {
  const { city, slug } = await params;
  const result = await load(() => serverApi({ revalidate: 60 }).events.bySlug(city, slug));
  if (!result.ok) return new Response('Not found', { status: result.notFound ? 404 : 503 });
  const event = result.data;
  const url = new URL(`/${event.citySlug}/events/${event.slug}`, serverEnv().siteUrl).toString();
  const ics = buildIcs(event, url);
  if (!ics) return new Response('This event has no date yet', { status: 404 });
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${event.slug}.ics"`,
      'Cache-Control': 'public, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  });
}
