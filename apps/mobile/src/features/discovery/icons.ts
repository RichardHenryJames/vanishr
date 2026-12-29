import type { IconName } from '@/ui/Icon';

/** The API names icons the way the web draws them (Lucide); this maps them to the Ionicons set the app ships. */
const MAP: Record<string, IconName> = {
  music: 'musical-notes', 'moon-star': 'moon', coffee: 'cafe', mic: 'mic', dumbbell: 'barbell', cpu: 'hardware-chip', palette: 'color-palette',
  mountain: 'trail-sign', hammer: 'hammer', handshake: 'people', 'graduation-cap': 'school', gift: 'gift', utensils: 'restaurant', wine: 'wine',
  beer: 'beer', sandwich: 'fast-food', soup: 'fast-food', 'ice-cream-cone': 'ice-cream', 'utensils-crossed': 'restaurant', trees: 'leaf',
  'flower-2': 'flower', waves: 'water', umbrella: 'umbrella', footprints: 'footsteps', landmark: 'business', frame: 'image', drama: 'happy',
  clapperboard: 'film', castle: 'business', 'shopping-basket': 'basket', 'shopping-bag': 'bag-handle', target: 'tennisball', 'gamepad-2': 'game-controller',
  trophy: 'football', 'ferris-wheel': 'balloon', 'book-open': 'library', laptop: 'desktop', 'map-pin': 'location',
};

export function apiIcon(name: string | null | undefined): IconName {
  return (name && MAP[name]) || 'sparkles';
}
