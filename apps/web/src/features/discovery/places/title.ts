import type { Lang, VenueType } from '@irl/shared';
import type { Translate } from '@/i18n/translate';
import { groupOfTypes, PLACE_GROUPS, typePlural } from '../content/names';

/** "Cafes in Bengaluru", "Parks and outdoors in Pune" or "Hangouts in Mumbai", in the reader's language. */
export function placesTitle(types: readonly string[], venueTypes: readonly VenueType[], locale: Lang, city: string, t: Translate): string {
  const group = groupOfTypes(types);
  if (group) return t('discovery.places.title', { type: PLACE_GROUPS[group].label[locale], city });
  if (types.length === 1) {
    const name = venueTypes.find((v) => v.id === types[0])?.names[locale] ?? types[0]!;
    return t('discovery.places.title', { type: typePlural(types[0]!, locale, name), city });
  }
  return t('discovery.places.titleAll', { city });
}
