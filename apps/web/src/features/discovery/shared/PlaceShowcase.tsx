'use client';

import { hasRealPhoto, rotated, type HangoutCard, type Page } from '@irl/shared';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { PlaceRows } from '../home/PlaceList';
import { PlacePhotoCard } from '../home/Spotlight';
import { MORE_PAGE, PHOTO_PAGE } from './showcaseSizes';

export interface ShowcaseQuery {
  city: string;
  category?: string;
  type?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
}

/** The first page of each list, rendered on the server. */
export interface ShowcaseInitial {
  photos: Page<HangoutCard> | null;
  more: Page<HangoutCard> | null;
}

const GRID = 'grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4';

/**
 * Places as a gallery: the ones with a real photo of their own as large cards (with "load more"), then the other popular ones as
 * compact rows, so a category never looks empty and no card pretends to show a place it does not. `visit` (0-15) changes
 * which popular places lead, so the page does not open the same way every time; distance order is never changed.
 */
export function PlaceShowcase({ query, initial, empty, visit = 0 }: { query: ShowcaseQuery; initial?: ShowcaseInitial; empty: ReactNode; visit?: number }) {
  const { t } = useI18n();
  const sort = query.lat !== undefined ? ('distance' as const) : ('popular' as const);
  const lead = sort === 'popular' ? visit : 0;
  const key = [query.city, query.category ?? '', query.type ?? '', query.lat, query.lng, query.radiusKm];
  const photos = useInfiniteQuery({
    queryKey: ['showcase-photos', ...key],
    queryFn: ({ pageParam }) => browserApi().hangouts.list({ ...query, sort, photo: true, limit: PHOTO_PAGE, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: Page<HangoutCard>) => last.nextCursor ?? undefined,
    initialData: initial?.photos ? { pages: [initial.photos], pageParams: [undefined] } : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const more = useQuery({
    queryKey: ['showcase-more', ...key],
    queryFn: () => browserApi().hangouts.list({ ...query, sort, limit: MORE_PAGE }),
    initialData: initial?.more ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  // Only the first page starts elsewhere, so "load more" keeps working through the rest.
  const gallery = photos.data?.pages.flatMap((p, i) => (i === 0 ? rotated(p.items, lead) : p.items)) ?? [];
  const pictured = [...new Map(gallery.filter((p) => hasRealPhoto(p.cover)).map((p) => [p.id, p])).values()];
  const rest = rotated((more.data?.items ?? []).filter((p) => !hasRealPhoto(p.cover)), lead).slice(0, 12);

  if ((photos.isPending && pictured.length === 0) || (more.isPending && rest.length === 0)) {
    return (
      <div className={GRID} aria-busy="true">
        <span className="sr-only">{t('a11y.loadingContent')}</span>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton aspect-[4/5] !rounded-[22px]" />
        ))}
      </div>
    );
  }
  if (pictured.length === 0 && rest.length === 0) {
    return photos.isError || more.isError ? <ErrorState compact onRetry={() => void Promise.all([photos.refetch(), more.refetch()])} /> : <>{empty}</>;
  }

  return (
    <div className="flex flex-col gap-6">
      {pictured.length > 0 ? (
        <>
          <ul className={`stagger ${GRID}`} aria-busy={photos.isFetching}>
            {pictured.map((p, i) => (
              <li key={p.id} className="aspect-[4/5]">
                <PlacePhotoCard place={p} sizes="(min-width: 1280px) 300px, (min-width: 768px) 32vw, 160px" priority={i < 2} />
              </li>
            ))}
          </ul>
          {photos.hasNextPage ? (
            <Button variant="secondary" className="self-center" loading={photos.isFetchingNextPage} loadingLabel={t('common.loading')} onClick={() => void photos.fetchNextPage()}>
              {t('discovery.explore.loadMore')}
            </Button>
          ) : null}
        </>
      ) : null}
      {rest.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-subsection">{pictured.length > 0 ? t('discovery.explore.morePlaces') : t('discovery.explore.placesHere')}</h2>
          <PlaceRows places={rest} label={t('discovery.explore.morePlaces')} />
        </section>
      ) : null}
    </div>
  );
}
