import type { City, Lang } from '@irl/shared';

/** Hindi names for the launch metros; the API's `nameLocal` is in each state's own script, which is not Hindi. */
const CITY_HI: Record<string, string> = {
  blr: 'बेंगलुरु', bom: 'मुंबई', del: 'दिल्ली NCR', hyd: 'हैदराबाद', pnq: 'पुणे', maa: 'चेन्नई', ccu: 'कोलकाता', amd: 'अहमदाबाद',
};

export function cityLabel(city: Pick<City, 'slug' | 'name' | 'nameLocal'>, locale: Lang): string {
  if (locale !== 'hi') return city.name;
  return CITY_HI[city.slug] ?? (city.nameLocal && /[\u0900-\u097F]/.test(city.nameLocal) ? city.nameLocal : city.name);
}

type Pair = { en: string; hi: string };

/** Plural names used in headings and titles such as "Cafes in Bengaluru". */
const TYPE_PLURALS: Record<string, Pair> = {
  restaurant: { en: 'Restaurants', hi: 'रेस्तराँ' },
  cafe: { en: 'Cafes', hi: 'कैफ़े' },
  bar: { en: 'Bars', hi: 'बार' },
  pub: { en: 'Pubs', hi: 'पब' },
  brewery: { en: 'Breweries', hi: 'ब्रुअरी' },
  nightclub: { en: 'Nightclubs', hi: 'नाइटक्लब' },
  fast_food: { en: 'Quick bites', hi: 'झटपट खाने के ठिकाने' },
  street_food: { en: 'Street food spots', hi: 'स्ट्रीट फ़ूड के अड्डे' },
  dessert: { en: 'Dessert places', hi: 'मिठाई और आइसक्रीम की दुकानें' },
  food_court: { en: 'Food courts', hi: 'फ़ूड कोर्ट' },
  park: { en: 'Parks', hi: 'पार्क' },
  garden: { en: 'Gardens', hi: 'बाग़-बगीचे' },
  lake: { en: 'Lakes', hi: 'झीलें' },
  beach: { en: 'Beaches', hi: 'समुद्र तट' },
  viewpoint: { en: 'Viewpoints', hi: 'व्यू पॉइंट' },
  trail: { en: 'Trails and nature spots', hi: 'ट्रेल और कुदरती जगहें' },
  museum: { en: 'Museums', hi: 'संग्रहालय' },
  art_gallery: { en: 'Art galleries', hi: 'कला दीर्घाएँ' },
  theatre: { en: 'Theatres', hi: 'थिएटर' },
  cinema: { en: 'Cinemas', hi: 'सिनेमा हॉल' },
  heritage: { en: 'Heritage sites', hi: 'विरासत स्थल' },
  market: { en: 'Markets', hi: 'बाज़ार' },
  mall: { en: 'Malls', hi: 'मॉल' },
  bowling: { en: 'Bowling alleys', hi: 'बॉलिंग के ठिकाने' },
  arcade: { en: 'Arcades and game zones', hi: 'आर्केड और गेम ज़ोन' },
  sports_venue: { en: 'Sports venues', hi: 'खेल परिसर' },
  amusement: { en: 'Amusement parks and zoos', hi: 'मनोरंजन पार्क और चिड़ियाघर' },
  bookstore: { en: 'Bookstores', hi: 'किताबों की दुकानें' },
  coworking: { en: 'Coworking spaces', hi: 'को-वर्किंग स्पेस' },
  activity_centre: { en: 'Activity centres', hi: 'गतिविधि केंद्र' },
  comedy_club: { en: 'Comedy clubs', hi: 'कॉमेडी क्लब' },
  live_music: { en: 'Live music venues', hi: 'लाइव म्यूज़िक के अड्डे' },
  campus: { en: 'College campuses', hi: 'कॉलेज कैंपस' },
};

/** Sets of types the home feed links to (`type=park,garden,…`). */
export const PLACE_GROUPS: Record<'outdoors' | 'nightlife', { types: string[]; icon: string; label: Pair }> = {
  outdoors: { types: ['park', 'garden', 'lake', 'beach', 'viewpoint', 'trail'], icon: 'trees', label: { en: 'Parks and outdoors', hi: 'पार्क और खुली जगहें' } },
  nightlife: { types: ['bar', 'pub', 'brewery', 'nightclub'], icon: 'moon-star', label: { en: 'Nightlife spots', hi: 'नाइटलाइफ़ के ठिकाने' } },
};

/** The types most people look for first; the rest are behind "More types". */
export const MAIN_PLACE_TYPES = ['cafe', 'restaurant', 'park', 'pub', 'bar', 'brewery', 'museum', 'market', 'mall', 'cinema', 'heritage', 'bookstore'] as const;

export function typePlural(typeId: string, locale: Lang, fallback = ''): string {
  return TYPE_PLURALS[typeId]?.[locale] ?? fallback;
}

export type PlaceGroup = keyof typeof PLACE_GROUPS;

/** The group whose types are exactly `types` (order does not matter). */
export function groupOfTypes(types: readonly string[]): PlaceGroup | null {
  const wanted = [...types].sort().join(',');
  return (Object.keys(PLACE_GROUPS) as PlaceGroup[]).find((g) => [...PLACE_GROUPS[g].types].sort().join(',') === wanted) ?? null;
}
