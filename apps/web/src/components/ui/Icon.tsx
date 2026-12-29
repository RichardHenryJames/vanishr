import {
  Beer, BookOpen, Castle, Clapperboard, Coffee, Cpu, Drama, Dumbbell, FerrisWheel, Flower2, Footprints, Frame, Gamepad2, GraduationCap, Gift,
  Hammer, Handshake, IceCreamCone, Landmark, Laptop, MapPin, Mic, MoonStar, Mountain, Music, Palette, Sandwich, ShoppingBag,
  ShoppingBasket, Soup, Sparkles, Target, Trees, Trophy, Umbrella, Utensils, UtensilsCrossed, Waves, Wine,
  type LucideIcon,
} from 'lucide-react';
import { createElement } from 'react';

/**
 * Icon names arrive from the API (`Category.icon`, `VenueType.icon`) as lucide names. Only the icons the data uses are bundled,
 * so adding a category with a new icon needs one line here; unknown names fall back to a generic pin.
 */
const API_ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  coffee: Coffee,
  wine: Wine,
  beer: Beer,
  music: Music,
  sandwich: Sandwich,
  soup: Soup,
  'ice-cream-cone': IceCreamCone,
  'utensils-crossed': UtensilsCrossed,
  trees: Trees,
  'flower-2': Flower2,
  waves: Waves,
  umbrella: Umbrella,
  mountain: Mountain,
  footprints: Footprints,
  landmark: Landmark,
  frame: Frame,
  drama: Drama,
  clapperboard: Clapperboard,
  castle: Castle,
  'shopping-basket': ShoppingBasket,
  'shopping-bag': ShoppingBag,
  target: Target,
  'gamepad-2': Gamepad2,
  trophy: Trophy,
  'ferris-wheel': FerrisWheel,
  'book-open': BookOpen,
  laptop: Laptop,
  palette: Palette,
  'map-pin': MapPin,
  'moon-star': MoonStar,
  mic: Mic,
  dumbbell: Dumbbell,
  cpu: Cpu,
  hammer: Hammer,
  handshake: Handshake,
  'graduation-cap': GraduationCap,
  gift: Gift,
  sparkles: Sparkles,
};

export function iconByName(name: string | null | undefined): LucideIcon {
  return (name && API_ICONS[name]) || MapPin;
}

export function hasApiIcon(name: string): boolean {
  return name in API_ICONS;
}

interface ApiIconProps {
  name: string | null | undefined;
  size?: number | string;
  className?: string;
  strokeWidth?: number;
}

/** Renders an icon the API named. Decorative by default (aria-hidden). */
export function ApiIcon({ name, size = 20, className, strokeWidth = 2 }: ApiIconProps) {
  return createElement(iconByName(name), { size, strokeWidth, className, 'aria-hidden': true });
}
