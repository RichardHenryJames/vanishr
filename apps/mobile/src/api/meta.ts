import { useQuery } from '@tanstack/react-query';
import type { Lang, MetaResponse } from '@irl/shared';
import { useLang } from '@/state/prefs';
import { api } from './client';

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: () => api.meta.get(), staleTime: 5 * 60_000, gcTime: 60 * 60_000 });
}

/** Feature flags default to the given value until /v1/meta answers, so an OTA or server switch can turn things off. */
export function useFeature(name: string, fallback: boolean): boolean {
  const meta = useMeta();
  const value = meta.data?.features?.[name];
  return typeof value === 'boolean' ? value : fallback;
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
