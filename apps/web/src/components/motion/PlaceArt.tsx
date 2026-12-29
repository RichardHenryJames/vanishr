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
 * gradient, a large type icon and a quiet ring pattern. Never a stock photo, never misleading about what the place looks like.
 */
export function PlaceArt({ seed, icon, venueType, color, ratio, label, className }: PlaceArtProps) {
  const h = hashString(seed);
  const fallback = FALLBACKS[h % FALLBACKS.length]!;
  const base = color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback.css;
  const darkText = color && /^#[0-9a-f]{6}$/i.test(color) ? prefersDarkText(color) : fallback.darkText;
  const rand = seededRandom(h);
  const rings = Array.from({ length: 3 }, (_, i) => ({ cx: 20 + rand() * 60, cy: 20 + rand() * 60, r: 22 + i * 16 + rand() * 8 }));
  const dots = Array.from({ length: 14 }, () => ({ cx: rand() * 100, cy: rand() * 100, r: 0.6 + rand() * 1.1 }));
  const ids = brandAssets.venueArt as string[];
  // The brand kit has one card per venue type (and `other`); only places without a type fall back to the generated card.
  const artId = venueType ? (ids.includes(venueType) ? venueType : ids.includes('other') ? 'other' : null) : null;
  const fg = artId ? 'var(--irl-text-on-dark)' : darkText ? 'var(--irl-text-on-accent)' : 'var(--irl-text-on-dark)';

  return (
    <div
      // `relative` would beat a caller's `absolute` (both are utilities) and collapse the card to zero height.
      className={cn(!className?.split(' ').includes('absolute') && 'relative', 'isolate overflow-hidden', className)}
      style={{
        aspectRatio: ratio,
        color: fg,
        background: `linear-gradient(150deg, color-mix(in oklab, ${base} 90%, var(--irl-surface-sunken)) 0%, color-mix(in oklab, ${base} 58%, var(--irl-inverse)) 100%)`,
      }}
      data-place-art={artId ?? 'generated'}
    >
      {artId ? (
        <ThemedImg light={`/brand/venue-art/${artId}.svg`} dark={`/brand/venue-art/${artId}-dark.svg`} width={800} height={600} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full opacity-30" aria-hidden="true">
            {rings.map((r, i) => (
              <circle key={i} cx={r.cx} cy={r.cy} r={r.r} fill="none" stroke="currentColor" strokeWidth="0.6" />
            ))}
            {dots.map((d, i) => (
              <circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill="currentColor" />
            ))}
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="block w-[34%] max-w-24 opacity-90 drop-shadow-sm" style={{ aspectRatio: '1' }}>
              <ApiIcon name={icon} size="100%" strokeWidth={1.5} />
            </span>
          </div>
        </>
      )}
      {label ? (
        <span className="absolute bottom-2 start-2 rounded-full px-2 py-0.5 text-caption font-bold backdrop-blur-sm" style={{ background: 'color-mix(in oklab, currentColor 16%, transparent)' }}>
          {label}
        </span>
      ) : null}
    </div>
  );
}
