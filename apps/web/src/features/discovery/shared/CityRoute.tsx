'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useCity } from '@/components/providers/MetaProvider';

/**
 * Keeps the chosen city and a `/[city]` URL in step: opening such a page selects its city, and picking another city in the header
 * then moves to the same page for that city.
 */
export function CityRoute({ slug, pathFor }: { slug: string; pathFor: string }) {
  const { city, setCity } = useCity();
  const router = useRouter();
  const adopted = useRef<string | null>(null);
  const seen = useRef<string | null>(null);

  useEffect(() => {
    const previous = seen.current;
    seen.current = city.slug;
    if (adopted.current !== slug) {
      adopted.current = slug;
      if (city.slug !== slug) setCity(slug);
      return;
    }
    // Only a change of city means the visitor picked another one (effects can run twice before the adopted city arrives).
    if (previous !== city.slug && city.slug !== slug) router.push(pathFor.replace('{city}', city.slug));
  }, [city.slug, slug, pathFor, router, setCity]);

  return null;
}
