'use client';

import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { HangoutCard } from '@/components/cards/PlaceCards';
import { LinkButton } from '@/components/ui/Button';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';

/** Where nothing is scheduled yet, the page still has places to go. */
export function PlacesMeanwhile({ city, category, fallback }: { city: string; category?: string; fallback: ReactNode }) {
  const { t } = useI18n();
  const places = useQuery({
    queryKey: ['places-meanwhile', city, category ?? ''],
    queryFn: () => browserApi().hangouts.list({ city, category, sort: 'popular', limit: 9 }),
    staleTime: 60_000,
  });

  if (places.isPending) return <div className="skeleton h-64 !rounded-card" aria-busy="true" />;
  if (!places.data?.items.length) return fallback;
  return (
    <section aria-labelledby="places-meanwhile" className="flex flex-col gap-4">
      <div>
        <h2 id="places-meanwhile" className="text-subsection">
          {t('discovery.category.noEvents')}
        </h2>
        <p className="mt-1 text-body text-fg-2">{t('discovery.category.noEventsBody')}</p>
      </div>
      <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {places.data.items.map((p) => (
          <li key={p.id}>
            <HangoutCard hangout={p} />
          </li>
        ))}
      </ul>
      <LinkButton href={`/${city}/places`} className="self-center">
        {t('discovery.city.placesCta')}
      </LinkButton>
    </section>
  );
}
