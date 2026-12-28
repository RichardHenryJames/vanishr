import { Easing } from 'react-native-reanimated';

/** Motion language from docs/irl/UX-BAR.md section 2. Durations in ms; springs are Reanimated spring configs. */
export const duration = { fast: 120, base: 220, slow: 360, hero: 520 } as const;

export const spring = {
  snappy: { damping: 20, stiffness: 260, mass: 0.9 },
  gentle: { damping: 22, stiffness: 140, mass: 1 },
  bouncy: { damping: 12, stiffness: 190, mass: 0.8 },
} as const;

/** cubic-bezier(0.2, 0, 0, 1) */
export const easing = { standard: Easing.bezier(0.2, 0, 0, 1) } as const;

export const stagger = { step: 40, maxItems: 8 } as const;

export const pressScale = { card: 0.97, control: 0.94 } as const;
