import { prefersReducedMotion } from './useReducedMotion';

export type HapticKind = 'light' | 'medium' | 'success' | 'warning';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  medium: 16,
  success: [10, 40, 18],
  warning: [24, 50, 24],
};

/**
 * Haptic feedback where the browser supports it (Android Chrome). UX-BAR haptics map: light = tap or snap, medium = toggle,
 * success = commit, warning = rejected. Skipped when the visitor asked for reduced motion; silently ignored elsewhere.
 */
export function haptic(kind: HapticKind): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function' || prefersReducedMotion()) return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Some browsers throw when vibration is blocked; feedback is optional.
  }
}
