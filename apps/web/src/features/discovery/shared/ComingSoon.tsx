'use client';

import type { City } from '@irl/shared';
import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Waitlist } from '@/components/shell/CitySelector';
import { useMeta } from '@/components/providers/MetaProvider';
import { useI18n } from '@/i18n/client';
import { cityLabel } from '../content/names';

/** A city that is not open yet: join the waitlist, or look at a city that is. */
export function ComingSoon({ city }: { city: City }) {
  const { t, locale } = useI18n();
  const { cities } = useMeta();
  const [done, setDone] = useState(false);
  const live = cities.filter((c) => c.status === 'live');
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-10 text-center">
      <span className="float-slow flex h-20 w-20 items-center justify-center rounded-full bg-accent-soft">
        <MapPin size={36} aria-hidden="true" />
      </span>
      <h1 className="text-headline">{t('discovery.city.notLive', { city: cityLabel(city, locale) })}</h1>
      {done ? (
        <p role="status" className="text-body font-bold">{t('city.waitlistDone', { city: cityLabel(city, locale) })}</p>
      ) : (
        <div className="w-full text-start">
          <Waitlist city={city} onDone={() => setDone(true)} />
        </div>
      )}
      {live.length > 0 ? (
        <ul className="flex flex-wrap justify-center gap-2">
          {live.map((c) => (
            <li key={c.id}>
              <Link href={`/${c.slug}`} className="press inline-flex min-h-11 items-center rounded-full bg-raised px-4 text-meta font-extrabold shadow-card hover:bg-sunken">
                {cityLabel(c, locale)}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
