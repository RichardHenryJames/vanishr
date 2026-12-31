import { env } from '@/config/env';
import { noteCampaign } from '@/linking/campaign';
import { parseLink } from '@/linking/parse';

/**
 * Every incoming link (App Links, universal links, irlaround://) is rewritten to an app route before Expo Router sees it, so
 * public web paths such as /blr/events/x open the right screen. Unknown links open the app at the start, or are ignored while
 * the app is running (other SDKs use their own URL schemes for sign-in callbacks).
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  try {
    noteCampaign(path);
    const route = parseLink(path, { webHost: env.webHost });
    if (route) return route;
  } catch {
    // A malformed link must never stop the app from opening.
  }
  return initial ? '/' : '';
}
