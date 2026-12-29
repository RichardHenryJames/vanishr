import type { IconName } from '@/ui/Icon';

/** The server's category icons use Lucide names; map them to the bundled Ionicons. */
const ICONS: Record<string, IconName> = {
  music: 'musical-notes', 'moon-star': 'moon', coffee: 'cafe', mic: 'mic', dumbbell: 'barbell', cpu: 'hardware-chip',
  palette: 'color-palette', mountain: 'trail-sign', hammer: 'hammer', handshake: 'people', 'graduation-cap': 'school', gift: 'gift',
  'musical-notes': 'musical-notes', happy: 'happy', restaurant: 'restaurant', leaf: 'leaf', laptop: 'laptop', 'color-palette': 'color-palette',
};

export const categoryIcon = (icon: string | null | undefined): IconName => (icon && ICONS[icon]) || 'sparkles';
