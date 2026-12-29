import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { venueArtSvgs } from '@/brand/venueArt.generated';
import { useTheme } from '@/theme/ThemeProvider';

const BY_CATEGORY: Record<string, string> = {
  music: 'nightclub',
  nightlife: 'nightclub',
  food: 'restaurant',
  'food-drink': 'restaurant',
  drinks: 'bar',
  comedy: 'theatre',
  arts: 'art_gallery',
  art: 'art_gallery',
  theatre: 'theatre',
  film: 'cinema',
  movies: 'cinema',
  sports: 'sports_venue',
  fitness: 'sports_venue',
  outdoors: 'park',
  nature: 'park',
  wellness: 'garden',
  tech: 'coworking',
  business: 'coworking',
  learning: 'bookstore',
  books: 'bookstore',
  games: 'arcade',
  gaming: 'arcade',
  markets: 'market',
  shopping: 'mall',
  culture: 'heritage',
  travel: 'viewpoint',
  family: 'amusement',
};

export function artKeyFor(venueType?: string | null, categoryId?: string | null): string {
  if (venueType && venueArtSvgs[venueType]) return venueType;
  const mapped = categoryId ? (BY_CATEGORY[categoryId] ?? categoryId) : null;
  return mapped && venueArtSvgs[mapped] ? mapped : 'other';
}

/** Stable small hash so the same place always gets the same composition. */
export function artVariant(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h) % 3;
}

/**
 * Deterministic branded art for places (and events) without photos: the brand's per-type art card, shifted by a stable variant so a
 * row of cafés does not look copy-pasted. Never a stock photo.
 */
export const PlaceArt = memo(function PlaceArt({ seed, venueType, categoryId, style }: { seed: string; venueType?: string | null; categoryId?: string | null; style?: StyleProp<ViewStyle> }) {
  const { isDark, colors } = useTheme();
  const art = venueArtSvgs[artKeyFor(venueType, categoryId)];
  const xml = (isDark ? art?.dark : art?.light) ?? art?.light;
  const variant = artVariant(seed);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.surfaceSunken }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { transform: [{ scaleX: variant === 1 ? -1 : 1 }, { scale: variant === 2 ? 1.18 : 1 }] }]}>
        {xml ? <SvgXml xml={xml} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" /> : null}
      </View>
    </View>
  );
});
