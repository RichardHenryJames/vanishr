/**
 * Web motion tokens, from UX-BAR section 2. Mobile uses the same names with Reanimated. Seconds, as `motion` expects.
 * CSS twins live in globals.css (`--dur-*`, `--ease-*`).
 */
export const duration = { fast: 0.12, base: 0.22, slow: 0.36, hero: 0.52 } as const;

export const spring = {
  snappy: { type: 'spring', damping: 20, stiffness: 260, mass: 0.9 },
  gentle: { type: 'spring', damping: 22, stiffness: 140, mass: 1 },
  bouncy: { type: 'spring', damping: 12, stiffness: 190, mass: 0.8 },
} as const;

export const easing = { standard: [0.2, 0, 0, 1] } as const;

/** 40 ms per item, first 8 items only, once per screen visit. */
export const stagger = { step: 0.04, max: 8 } as const;

export const pressScale = { card: 0.97, small: 0.94 } as const;

/** Auto-advance interval of the hero carousel. */
export const HERO_INTERVAL_MS = 6000;
