import type { Metadata } from 'next';
import { CreateHome, CreateSoon, GoingComposer, PlanSoon } from '@/components/create/CreateViews';
import { PlacePicker } from '@/components/create/PlacePicker';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity, getMeta } from '@/lib/city';
import { buildDays } from '@/lib/dates';
import { isDateKey, isUuid, oneOf, param, type SearchParams } from '@/lib/params';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('create.title'), robots: { index: false, follow: true } };
}

export default async function CreatePage({ searchParams }: { searchParams: SearchParams }) {
  const [query, { locale }, session, city, { meta }] = await Promise.all([searchParams, getI18n(), getSession(), getCity(), getMeta()]);
  const type = oneOf(param(query.type), ['event', 'plan', 'community', 'going']);
  if (!type) return <CreateHome />;
  if (type === 'event' || type === 'community') return <CreateSoon type={type} />;

  const venueParam = param(query.venue, 40);
  const venueId = isUuid(venueParam) ? venueParam : undefined;
  const api = serverApi({ token: session?.accessToken, lang: locale, revalidate: 60 });
  const venue = venueId ? await load(() => api.venues.get(venueId)) : null;

  if (type === 'plan') {
    const date = param(query.date);
    return <PlanSoon venue={venue?.ok ? venue.data : null} date={isDateKey(date) ? date : null} />;
  }

  if (venue?.ok) {
    const timezone = meta.cities.find((c) => c.slug === venue.data.citySlug)?.timezone ?? city.timezone;
    const going = await load(() => api.venues.going(venue.data.id, { from: buildDays(timezone, 1)[0], days: 14 }));
    return <GoingComposer key={venue.data.id} venue={venue.data} timezone={timezone} going={going.ok ? going.data : undefined} />;
  }

  const popular = await load(() => api.hangouts.list({ city: city.slug, sort: 'popular', limit: 8 }));
  return <PlacePicker popular={popular.ok ? popular.data.items : []} missing={Boolean(venueId)} />;
}
