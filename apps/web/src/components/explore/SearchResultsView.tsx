'use client';

import type { SearchResults } from '@irl/shared';
import { Building2, MapPinned } from 'lucide-react';
import type { ReactNode } from 'react';
import { EventCard } from '@/components/cards/EventCard';
import { VenueCard } from '@/components/cards/PlaceCards';
import { CommunityCard, UserRow } from '@/components/cards/SocialCards';
import { cityDisplayName, useMeta } from '@/components/providers/MetaProvider';
import { StatusBadge } from '@/components/ui/Badge';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { useI18n } from '@/i18n/client';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <SectionHeader title={title} />
      {children}
    </section>
  );
}

const GRID = 'stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3';
const ROWS = 'divide-y divide-line rounded-card bg-raised px-4 shadow-card';

/** Everything `/v1/search` found for a query, grouped by kind. */
export function SearchResultsView({ results }: { results: SearchResults }) {
  const { t, tn, locale } = useI18n();
  const { cities } = useMeta();
  const { events, venues, communities, users, organizers, locations } = results;
  const empty = [events, venues, communities, users, organizers, locations].every((list) => list.length === 0);
  const cityName = (slug: string) => {
    const city = cities.find((c) => c.slug === slug);
    return city ? cityDisplayName(city, locale) : slug;
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t('explore.results', { query: results.query })}
        className="mb-0"
        actions={
          <LinkButton href="/explore" variant="secondary" size="sm">
            {t('common.clear')}
          </LinkButton>
        }
      />
      {empty ? <EmptyState title={t('explore.noResults', { query: results.query })} body={t('explore.noResultsBody')} action={<LinkButton href="/explore">{t('nav.explore')}</LinkButton>} /> : null}
      {events.length > 0 ? (
        <Section title={t('explore.events')}>
          <ul className="stagger grid gap-3 md:grid-cols-2">
            {events.map((e) => (
              <li key={e.id}>
                <EventCard event={e} variant="compact" />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {venues.length > 0 ? (
        <Section title={t('explore.places')}>
          <ul className={GRID}>
            {venues.map((v) => (
              <li key={v.id}>
                <VenueCard venue={v} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {communities.length > 0 ? (
        <Section title={t('explore.communities')}>
          <ul className={GRID}>
            {communities.map((c) => (
              <li key={c.id}>
                <CommunityCard community={c} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {users.length > 0 ? (
        <Section title={t('explore.people')}>
          <ul className={ROWS}>
            {users.map((u) => (
              <li key={u.id}>
                <UserRow user={u} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {organizers.length > 0 ? (
        <Section title={t('explore.organizers')}>
          <ul className={ROWS}>
            {organizers.map((o) => (
              <li key={o.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken">
                  <Building2 size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-body font-bold">{o.name}</span>
                {o.verified ? <StatusBadge kind="verified" /> : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {locations.length > 0 ? (
        <Section title={t('explore.areas')}>
          <ul className={ROWS}>
            {locations.map((l) => (
              <li key={`${l.citySlug}-${l.name}`} className="flex min-h-14 items-center gap-3 py-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft">
                  <MapPinned size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-bold">{l.name}</span>
                  <span className="block text-caption text-fg-2">
                    {cityName(l.citySlug)} · {tn('explore.areaPlaces', l.venueCount)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
