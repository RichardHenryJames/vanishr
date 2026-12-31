import { campaignFields, hasCampaign, type AnalyticsBatch, type AnalyticsEventInput, type AnalyticsEventName } from '@irl/shared';
import { COOKIE } from '@/lib/cookies';
import { getRuntimeConfig } from '@/lib/config';

/**
 * First-party analytics: events are batched and posted to `/v1/analytics/events`; there is no third-party SDK.
 * Nothing is recorded or sent until the visitor allows it, and the anonymous id can be reset at any time.
 */
export type Consent = 'granted' | 'denied';

const CONSENT_KEY = 'irl_analytics_consent';
const ANON_KEY = 'irl_anon_id';
const CAMPAIGN_KEY = 'irl_campaign';
const MAX_BATCH = 20;
const MAX_QUEUE = 100;
const FLUSH_MS = 5000;

let queue: AnalyticsEventInput[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let hooked = false;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function getConsent(): Consent | null {
  const value = storage()?.getItem(CONSENT_KEY);
  return value === 'granted' || value === 'denied' ? value : null;
}

export function subscribeConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setConsent(consent: Consent): void {
  storage()?.setItem(CONSENT_KEY, consent);
  if (consent === 'denied') {
    queue = [];
    storage()?.removeItem(ANON_KEY);
  }
  for (const fn of listeners) fn();
}

function newId(): string {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(16)}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`;
}

export function getAnonId(): string {
  const store = storage();
  let id = store?.getItem(ANON_KEY);
  if (!id) {
    id = newId();
    store?.setItem(ANON_KEY, id);
  }
  return id;
}

/** Forgets the current anonymous id (and anything still queued) so later events cannot be linked to earlier ones. */
export function resetAnonId(): string {
  queue = [];
  const store = storage();
  store?.removeItem(ANON_KEY);
  return getConsent() === 'granted' ? getAnonId() : '';
}

function citySlug(): string | null {
  if (typeof document === 'undefined') return null;
  const hit = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE.city}=`));
  return hit ? decodeURIComponent(hit.slice(COOKIE.city.length + 1)) : null;
}

type Campaign = Pick<AnalyticsBatch, 'utmSource' | 'utmMedium' | 'utmCampaign' | 'referrerHost'>;

/** How this visit started (the landing link's campaign and the referring site), kept for the tab and sent only with consented events. */
export function campaign(): Campaign {
  if (typeof window === 'undefined') return {};
  try {
    const landing = campaignFields(window.location.search);
    const stored = sessionStorage.getItem(CAMPAIGN_KEY);
    if (stored && !hasCampaign(landing)) return JSON.parse(stored) as Campaign;
    const referrer = document.referrer ? new URL(document.referrer) : null;
    const found: Campaign = { ...landing, referrerHost: referrer && referrer.host !== window.location.host ? referrer.hostname.toLowerCase() : null };
    sessionStorage.setItem(CAMPAIGN_KEY, JSON.stringify(found));
    return found;
  } catch {
    return {};
  }
}
// Read on load, before moving around the site drops the landing link's query.
campaign();

export interface TrackOptions {
  entityType?: AnalyticsEventInput['entityType'];
  entityId?: string | null;
  surface?: string | null;
  props?: Record<string, string | number | boolean>;
}

export function track(name: AnalyticsEventName, options: TrackOptions = {}): void {
  if (typeof window === 'undefined' || getConsent() !== 'granted') return;
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push({ name, occurredAt: new Date().toISOString(), ...options });
  hook();
  if (queue.length >= MAX_BATCH) void flush();
  else if (!timer) timer = setTimeout(() => void flush(), FLUSH_MS);
}

function hook(): void {
  if (hooked || typeof window === 'undefined') return;
  hooked = true;
  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush(true);
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', () => void flush(true));
}

/** Sends what is queued. `keepalive` lets the request outlive a closing page; it carries no credentials. */
export async function flush(keepalive = false): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (queue.length === 0 || getConsent() !== 'granted') return;
  const events = queue.splice(0, MAX_BATCH);
  try {
    await fetch(`${getRuntimeConfig().apiUrl}/v1/analytics/events`, {
      method: 'POST',
      keepalive,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anonId: getAnonId(), platform: 'web', citySlug: citySlug(), ...campaign(), events }),
    });
  } catch {
    // Analytics must never affect the page. Dropped events are acceptable.
  }
  if (queue.length > 0) timer = setTimeout(() => void flush(), FLUSH_MS);
}

/** Test hook. */
export function __queueLength(): number {
  return queue.length;
}
