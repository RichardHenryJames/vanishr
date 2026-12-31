import { AppState, Platform } from 'react-native';
import type { AnalyticsEventInput, AnalyticsEventName } from '@irl/shared';
import { api } from '@/api/client';
import { currentCampaign } from '@/linking/campaign';
import { prefs } from '@/state/prefs';

/**
 * First-party analytics only: events are batched and sent to /v1/analytics/events with an anonymous install id.
 * No third-party SDK, no email, no coordinates. Switched off by the person in Settings (analyticsConsent).
 */
const MAX_QUEUE = 200;
const BATCH = 20;
const FLUSH_MS = 15_000;

let queue: AnalyticsEventInput[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let sending = false;

export function track(name: AnalyticsEventName, extra: Omit<AnalyticsEventInput, 'name' | 'occurredAt'> = {}) {
  const p = prefs.get();
  if (!p.analyticsConsent || !p.loaded) return;
  queue.push({ name, occurredAt: new Date().toISOString(), ...extra });
  if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE);
  if (queue.length >= BATCH) void flush();
  else schedule();
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, FLUSH_MS);
}

export async function flush() {
  if (sending || queue.length === 0) return;
  const p = prefs.get();
  if (!p.analyticsConsent) {
    queue = [];
    return;
  }
  sending = true;
  const events = queue.slice(0, 50);
  try {
    await api.analytics.send({ anonId: p.anonId, platform: Platform.OS === 'ios' ? 'ios' : 'android', citySlug: p.citySlug, ...currentCampaign(), events });
    queue = queue.slice(events.length);
  } catch {
    // Keep the events for the next attempt; the queue is capped so this cannot grow without bound.
  } finally {
    sending = false;
  }
  if (queue.length > 0) schedule();
}

/** Drops everything queued and starts a new anonymous id (Settings > Reset my anonymous ID). */
export function resetAnalytics() {
  queue = [];
  prefs.resetAnonId();
}

let started = false;
export function startAnalytics() {
  if (started) return;
  started = true;
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') void flush();
  });
  track('app_open');
}
