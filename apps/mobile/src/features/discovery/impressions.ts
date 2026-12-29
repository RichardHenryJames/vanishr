import type { AnalyticsEventInput } from '@irl/shared';
import { track } from '@/analytics/track';

const seen = new Set<string>();

/** One impression per event per app session and surface (organiser analytics counts these). */
export function trackImpression(entityType: NonNullable<AnalyticsEventInput['entityType']>, id: string, surface: string) {
  const key = `${surface}:${id}`;
  if (seen.has(key) || entityType !== 'event') return;
  seen.add(key);
  track('event_impression', { entityType, entityId: id, surface });
}
