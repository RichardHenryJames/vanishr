/**
 * Ad rules, kept pure so they can be tested. They mirror the legacy app (android/.../Ads.java): never in chat, sign-in, age,
 * safety, report, going/visibility or onboarding screens; a full-screen ad only after a finished flow, never on the first one,
 * and at most once every 90 seconds. Consent (UMP) comes first and non-production builds use Google's test units.
 */
export const FULL_SCREEN_GAP_MS = 90_000;
export const FULL_SCREEN_EXPIRY_MS = 55 * 60_000;

export interface FullScreenState {
  completedFlows: number;
  completedAtLastAd: number;
  lastShownAt: number | null;
}

export function canShowFullScreen(now: number, state: FullScreenState): boolean {
  if (state.completedFlows < 2 || state.completedFlows === state.completedAtLastAd) return false;
  return state.lastShownAt === null || now - state.lastShownAt >= FULL_SCREEN_GAP_MS;
}

export type AdKind = 'banner' | 'native' | 'interstitial';

/** Production uses the unit id from the environment (or nothing); every other build uses Google's test unit. */
export function adUnitId(kind: AdKind, options: { production: boolean; configured: Record<AdKind, string>; test: Record<AdKind, string> }): string | null {
  if (!options.production) return options.test[kind];
  return /^ca-app-pub-\d+\/\d+$/.test(options.configured[kind]) ? options.configured[kind] : null;
}

export function adsAllowed(options: { enabledAtBuild: boolean; featureFlag: boolean; consentAllows: boolean; started: boolean }): boolean {
  return options.enabledAtBuild && options.featureFlag && options.consentAllows && options.started;
}
