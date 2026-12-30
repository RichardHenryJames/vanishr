import type { EventCard, Lang, Price } from './types';

const LOCALES: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };

/** Public path of an event page, e.g. /blr/events/live-music-weekend. */
export const eventPath = (citySlug: string, slug: string) => `/${citySlug}/events/${slug}`;
export const venuePath = (citySlug: string, slug: string) => `/${citySlug}/venues/${slug}`;
export const communityPath = (citySlug: string, slug: string) => `/${citySlug}/communities/${slug}`;
export const cityPath = (citySlug: string) => `/${citySlug}`;
export const planSharePath = (token: string) => `/p/${token}`;
export const userPath = (username: string) => `/u/${username}`;
export const organizerPath = (slug: string) => `/o/${slug}`;

export function formatDistance(km: number | null | undefined): string | null {
  if (km === null || km === undefined || Number.isNaN(km)) return null;
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function formatPrice(price: Price): string {
  return price.label;
}

/** The price line for an event. Curated suggestions carry no price, so they show none rather than "Price not listed". */
export function priceText(event: Pick<EventCard, 'price' | 'confidence'>): string {
  const { price } = event;
  return event.confidence === 'suggestion' && !price.isFree && price.min === null && price.max === null ? '' : price.label;
}

/** "Sat, 3 Jan · 7:30 pm" in the event's own time zone. */
export function formatEventWhen(startsAt: string | null, timezone: string, lang: Lang = 'en', endsAt?: string | null): string {
  if (!startsAt) return lang === 'hi' ? 'तारीख़ जल्द' : 'Date to be announced';
  const start = new Date(startsAt);
  const day = new Intl.DateTimeFormat(LOCALES[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone }).format(start);
  const time = (d: Date) => new Intl.DateTimeFormat(LOCALES[lang], { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: timezone }).format(d);
  return endsAt ? `${day} · ${time(start)} – ${time(new Date(endsAt))}` : `${day} · ${time(start)}`;
}

/** Relative day label in the event's time zone: Today, Tomorrow, or the weekday. */
export function dayLabel(startsAt: string | null, timezone: string, lang: Lang = 'en', now: Date = new Date()): string {
  if (!startsAt) return '';
  const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(d);
  const start = new Date(startsAt);
  const today = key(now);
  if (key(start) === today) return lang === 'hi' ? 'आज' : 'Today';
  if (key(start) === key(new Date(now.getTime() + 86_400_000))) return lang === 'hi' ? 'कल' : 'Tomorrow';
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: 'long', timeZone: timezone }).format(start);
}

export function isSample(event: Pick<EventCard, 'confidence'>): boolean {
  return event.confidence === 'demo';
}

export function isSuggestion(event: Pick<EventCard, 'confidence'>): boolean {
  return event.confidence === 'suggestion';
}

/** Compact count: 1.2k, 12k. */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(n / 1000)}k`;
}
