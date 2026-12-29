import type { Metadata } from 'next';
import { CreateHome, GoingComposer } from '@/components/create/CreateViews';
import { PlacePicker } from '@/components/create/PlacePicker';
import { CommunityComposer } from '@/features/social/create/CommunityComposer';
import { EventComposer } from '@/features/social/create/EventComposer';
import { PlanComposer } from '@/features/social/create/PlanComposer';
import { accountPage } from '@/features/social/lib/account-page';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity, getMeta } from '@/lib/city';
import { buildDays } from '@/lib/dates';
import { isDateKey, isUuid, oneOf, param, type SearchParams } from '@/lib/params';
import { routes } from '@/lib/routes';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('create.title'), robots: { index: false, follow: true } };
}

const uuidParam = (value: string | string[] | undefined) => {
  const text = param(value, 40);
  return isUuid(text) ? text : undefined;
};

export default async function CreatePage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { locale, t }, session, city, { meta }] = await Promise.all([searchParams, getI18n(), getSession(), getCity(), getMeta()]);
  const type = oneOf(param(query.type), ['event', 'plan', 'community', 'going']);
  if (!type) return <CreateHome />;

  const venueId = uuidParam(query.venue);
  const eventId = uuidParam(query.event);
  const editId = uuidParam(query.edit);
  const organizerId = uuidParam(query.organizer);
  const date = param(query.date);
  const dateKey = isDateKey(date) ? date : null;

  if (type !== 'going') {
    const next = new URLSearchParams({ type });
    for (const [key, value] of Object.entries({ venue: venueId, event: eventId, edit: editId, organizer: organizerId, date: dateKey ?? undefined })) {
      if (value) next.set(key, value);
    }
    return accountPage({
      path: `/create?${next}`,
      title: t(type === 'event' ? 'create.event' : type === 'plan' ? 'create.plan' : 'create.community'),
      reason: 'create',
      render: async ({ api }) => {
        if (type === 'community') return <CommunityComposer />;
        if (type === 'event') return <EventComposer key={editId ?? 'new'} editId={editId} organizerId={organizerId} />;
        const [venue, event] = await Promise.all([venueId ? load(() => api.venues.get(venueId)) : null, eventId ? load(() => api.events.get(eventId)) : null]);
        const place = venue?.ok ? venue.data : null;
        const found = event?.ok ? event.data : null;
        const back = (place && routes.venue(place.citySlug, place.slug)) || (found && routes.event(found.citySlug, found.slug)) || '/create';
        return <PlanComposer key={`${venueId}-${eventId}-${dateKey}`} prefill={{ venue: place, event: found, date: dateKey }} backHref={back} />;
      },
    });
  }

  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
  const venue = venueId ? await load(() => api.venues.get(venueId)) : null;
  if (venue?.ok) {
    const timezone = meta.cities.find((c) => c.slug === venue.data.citySlug)?.timezone ?? city.timezone;
    const going = await load(() => api.venues.going(venue.data.id, { from: buildDays(timezone, 1)[0], days: 14 }));
    return <GoingComposer key={venue.data.id} venue={venue.data} timezone={timezone} going={going.ok ? going.data : undefined} />;
  }

  const popular = await load(() => api.hangouts.list({ city: city.slug, sort: 'popular', limit: 8 }));
  return <PlacePicker popular={popular.ok ? popular.data.items : []} missing={Boolean(venueId)} />;
}
