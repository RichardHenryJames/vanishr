import { createStore } from '@/state/createStore';
import { useReducedMotionPref } from '@/motion/useMotion';
import type { SharedKind } from '@/motion/shared';

/**
 * The same event or place can appear more than once on a screen (hero and a rail), and a shared-element transition needs one
 * source. The card that was tapped claims the cover; every other copy of that item drops its tag until another one claims it.
 */
const store = createStore<{ claim: string | null }>({ claim: null });

type CoverKind = SharedKind | 'collection';

export function claimCover(kind: CoverKind, id: string, surface: string) {
  store.set({ claim: `${kind}:${id}:${surface}` });
}

export function useCoverTag(kind: CoverKind, id: string, surface: string): { sharedTransitionTag?: string } {
  const reduced = useReducedMotionPref();
  const yielded = store.use((s) => s.claim !== null && s.claim.startsWith(`${kind}:${id}:`) && s.claim !== `${kind}:${id}:${surface}`);
  return reduced || yielded ? {} : { sharedTransitionTag: `${kind}-cover-${id}` };
}
