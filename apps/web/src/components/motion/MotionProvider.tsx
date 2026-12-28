'use client';

import { LazyMotion, MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

const loadFeatures = () => import('./features').then((mod) => mod.default);

/**
 * Loads the `motion` animation features lazily, after first paint, so the library stays out of the first-load bundle.
 * `reducedMotion="user"` makes every `m.*` component drop transform and layout animation when the visitor prefers less motion.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
