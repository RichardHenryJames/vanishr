import { cn } from '@/lib/cn';
import { hashString, prefersDarkText, seededRandom } from '@/lib/color';
import brandAssets from '@/generated/brand-assets.json';
import { ApiIcon } from '@/components/ui/Icon';
import { ThemedImg } from '@/components/ui/ThemedImg';

export interface PlaceArtProps {
  /** Seed for the pattern (venue id or slug). The same seed always draws the same card. */
  seed: string;
  /** Lucide icon name from `VenueType.icon`. */
  icon?: string | null;
  /** Venue type id (`cafe`, `park` ...). Picks the brand art card from `brand/dist/venue-art` (light and dark). Omit for non-places (events, communities): they get the generated card. */
  venueType?: string;
  /** Base colour: the category colour of the venue type (`#rrggbb`). Falls back to a theme palette picked from the seed. */
  color?: string | null;
  /** Aspect ratio of the box. Leave undefined to fill a parent that already has a size. */
  ratio?: number;
  label?: string;
  /** Leave the icon out where text covers the picture (the hero). */
  noIcon?: boolean;
  className?: string;
}

// Theme-aware fallbacks (CSS variables, so they follow light and dark). `dark` says whether the colour needs dark text.
const FALLBACKS = [
  { css: 'var(--irl-violet)', darkText: false },
  { css: 'var(--irl-accent)', darkText: true },
  { css: 'var(--irl-success)', darkText: false },
  { css: 'var(--irl-warning)', darkText: true },
  { css: 'var(--irl-text-tertiary)', darkText: false },
] as const;

/**
 * Deterministic branded card for places that have no photo (most OpenStreetMap places do not): the venue type's colour as a
 * soft mesh gradient with the type icon on a frosted disc. Never a stock photo, never misleading about what the place looks like.
 */
export function PlaceArt({ seed, icon, venueType, color, ratio, label, noIcon, className }: PlaceArtProps) {
  const h = hashString(seed);
  const fallback = FALLBACKS[h % FALLBACKS.length]!;
  const base = color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback.css;
  const darkText = color && /^#[0-9a-f]{6}$/i.test(color) ? prefersDarkText(color) : fallback.darkText;
  const rand = seededRandom(h);
  // Where the two washes of light sit, so neighbouring cards do not look like copies of each other.
  const [lightX, lightY, shadeX, shadeY] = [rand() * 45, rand() * 35, 55 + rand() * 45, 65 + rand() * 35].map(Math.round);
  const ids = brandAssets.venueArt as string[];
  // The brand kit has one card per venue type (and `other`); only places without a type fall back to the generated card.
  const artId = venueType ? (ids.includes(venueType) ? venueType : ids.includes('other') ? 'other' : null) : null;
  const fg = artId ? 'var(--irl-text-on-dark)' : darkText ? 'var(--irl-text-on-accent)' : 'var(--irl-text-on-dark)';
  // Small per-place variation, so neighbouring cafes do not look like copies of each other.
  const variation = { filter: `hue-rotate(${(h % 9) * 7 - 28}deg)`, transform: h & 16 ? 'scaleX(-1)' : undefined };

  return (
    <div
      // `relative` would beat a caller's `absolute` (both are utilities) and collapse the card to zero height.
      className={cn(!className?.split(' ').includes('absolute') && 'relative', 'isolate overflow-hidden', className)}
      style={{
        aspectRatio: ratio,
        color: fg,
        background: [
          `radial-gradient(120% 90% at ${lightX}% ${lightY}%, color-mix(in oklab, ${base} 45%, white) 0%, transparent 60%)`,
          `radial-gradient(110% 100% at ${shadeX}% ${shadeY}%, color-mix(in oklab, ${base} 45%, var(--irl-inverse)) 0%, transparent 65%)`,
          `linear-gradient(135deg, ${base}, color-mix(in oklab, ${base} 70%, var(--irl-inverse)))`,
        ].join(', '),
      }}
      data-place-art={artId ?? 'generated'}
    >
      {artId ? (
        <ThemedImg light={`/brand/venue-art/${artId}.svg`} dark={`/brand/venue-art/${artId}-dark.svg`} width={800} height={600} className="absolute inset-0 h-full w-full object-cover" style={variation} />
      ) : noIcon ? null : (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex aspect-square w-[42%] max-w-24 items-center justify-center rounded-full backdrop-blur-sm" style={{ background: 'color-mix(in oklab, currentColor 14%, transparent)' }}>
            <span className="block aspect-square w-[52%]">
              <ApiIcon name={icon} size="100%" strokeWidth={1.6} />
            </span>
          </span>
        </div>
      )}
      {label ? (
        <span className="absolute bottom-2 start-2 rounded-full px-2 py-0.5 text-caption font-bold backdrop-blur-sm" style={{ background: 'color-mix(in oklab, currentColor 16%, transparent)' }}>
          {label}
        </span>
      ) : null}
    </div>
  );
}
