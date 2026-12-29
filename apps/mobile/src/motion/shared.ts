import { isReducedMotion } from './useMotion';

export type SharedKind = 'event' | 'venue' | 'community';

/**
 * Card to detail shared-element transition: give the card cover and the detail hero the same tag (Reanimated shared transitions,
 * enabled by default in Reanimated 4.8 on the New Architecture). With reduced motion the tag is omitted and screens just fade.
 */
export function sharedCover(kind: SharedKind, id: string): { sharedTransitionTag?: string } {
  return isReducedMotion() ? {} : { sharedTransitionTag: `${kind}-cover-${id}` };
}
