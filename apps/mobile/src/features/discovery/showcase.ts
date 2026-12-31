import { hasRealPhoto, type HangoutCard, type VenueType } from '@irl/shared';

/** The kinds of place most people look for first (the web's list); a chosen category offers all of its own kinds instead. */
const MAIN_PLACE_TYPES = ['cafe', 'restaurant', 'park', 'pub', 'bar', 'brewery', 'museum', 'market', 'mall', 'cinema', 'heritage', 'bookstore'];

export function placeTypeChips(types: VenueType[], category: string | null): VenueType[] {
  if (category) return types.filter((v) => v.categoryId === category);
  return MAIN_PLACE_TYPES.flatMap((id) => types.find((v) => v.id === id) ?? []);
}

/**
 * Places with a real photo of their own for the gallery (older servers ignore `photo`, so filter here too), and the popular
 * ones without one as compact rows, so no card pretends to show a place it does not.
 */
export function splitShowcase(photos: HangoutCard[], popular: HangoutCard[]) {
  const pictured = [...new Map(photos.filter((p) => hasRealPhoto(p.cover)).map((p) => [p.id, p])).values()];
  const rest = popular.filter((p) => !hasRealPhoto(p.cover)).slice(0, 12);
  return { pictured, rest };
}
