'use client';

import type { ReactNode } from 'react';
import { LinkButton } from '@/components/ui/Button';
import { useI18n } from '@/i18n/client';
import { PlaceShowcase } from './PlaceShowcase';

/** Where nothing is scheduled yet, the page still has places to go. */
export function PlacesMeanwhile({ city, category, fallback }: { city: string; category?: string; fallback: ReactNode }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="places-meanwhile" className="flex flex-col gap-4">
      <div>
        <h2 id="places-meanwhile" className="text-subsection">
          {t('discovery.category.noEvents')}
        </h2>
        <p className="mt-1 text-body text-fg-2">{t('discovery.category.noEventsBody')}</p>
      </div>
      <PlaceShowcase query={{ city, category }} empty={fallback} />
      <LinkButton href={`/${city}/places`} className="self-center">
        {t('discovery.city.placesCta')}
      </LinkButton>
    </section>
  );
}
