import { useQuery } from '@tanstack/react-query';
import { offered, type ImageRef, type Lang, type MetaResponse } from '@irl/shared';
import { useLang } from '@/state/prefs';
import { shownImage } from '@/util/images';
import { api } from './client';
import { STATIC_STALE_MS } from './queryClient';

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: () => api.meta.get(), staleTime: STATIC_STALE_MS, gcTime: 24 * 60 * 60_000 });
}

/** Filters server images by `features.standInPhotos`; null means "draw the fallback art". */
export function useShownImage() {
  const standInPhotos = useMeta().data?.features?.standInPhotos;
  return (image: ImageRef | null | undefined) => shownImage(image, standInPhotos);
}

/** Feature flags default to the given value until /v1/meta answers, so an OTA or server switch can turn things off. */
export function useFeature(name: string, fallback: boolean): boolean {
  const meta = useMeta();
  const value = meta.data?.features?.[name];
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * The categories and kinds of place a city has something for, so filters never lead nowhere; the selected ones stay, and
 * everything is offered when the city's content is unknown.
 */
export function useCityOptions(citySlug: string | null | undefined, selected: (string | null | undefined)[] = []) {
  const meta = useMeta().data;
  const content = meta?.cities.find((c) => c.slug === citySlug)?.content;
  const keep = selected.map((id) => id ?? undefined);
  return {
    categories: offered(meta?.categories ?? [], content?.categoryIds, keep),
    venueTypes: offered(meta?.venueTypes ?? [], content?.venueTypeIds, keep),
  };
}

export function venueTypeName(meta: MetaResponse | undefined, id: string, lang: Lang): string {
  return meta?.venueTypes.find((v) => v.id === id)?.names[lang] ?? id.replace(/_/g, ' ');
}

export function useVenueTypeName() {
  const meta = useMeta();
  const lang = useLang();
  return (id: string) => venueTypeName(meta.data, id, lang);
}

export function useCity(slug: string | null) {
  const meta = useMeta();
  return meta.data?.cities.find((c) => c.slug === slug) ?? null;
}
