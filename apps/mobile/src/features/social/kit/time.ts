import type { Lang } from '@irl/shared';
import { localeTag, translate, translatePlural } from '@/i18n';

const DAY = 86_400_000;

function startOfDay(at: Date) {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
}

/** Compact age in the device time zone: now, 5m, 3h, Yesterday, 4d, then the date. */
export function timeAgo(iso: string, lang: Lang, now: Date = new Date()): string {
  const at = new Date(iso);
  const diff = Math.max(0, now.getTime() - at.getTime());
  if (diff < 60_000) return translate(lang, 'social.time.now');
  if (diff < 3_600_000) return translate(lang, 'social.time.minutes', { count: Math.floor(diff / 60_000) });
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days === 0) return translate(lang, 'social.time.hours', { count: Math.floor(diff / 3_600_000) });
  if (days === 1) return translate(lang, 'social.time.yesterday');
  if (days < 7) return translate(lang, 'social.time.days', { count: days });
  return new Intl.DateTimeFormat(localeTag(lang), { day: 'numeric', month: 'short' }).format(at);
}

export function clockTime(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(localeTag(lang), { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
}

/** Day separator label of a chat thread. */
export function dayHeading(iso: string, lang: Lang, now: Date = new Date()): string {
  const at = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days === 0) return translate(lang, 'social.time.today');
  if (days === 1) return translate(lang, 'social.time.yesterday');
  return new Intl.DateTimeFormat(localeTag(lang), { weekday: 'short', day: 'numeric', month: 'short' }).format(at);
}

export function sameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

/** "in 25 min", "in 3 h", "in 2 days" for a future instant; null once it has passed. */
export function timeUntil(iso: string, lang: Lang, now: Date = new Date()): string | null {
  const diff = new Date(iso).getTime() - now.getTime();
  if (diff <= 0) return null;
  if (diff < 3_600_000) return translate(lang, 'social.time.inMinutes', { count: Math.max(1, Math.round(diff / 60_000)) });
  if (diff < DAY) return translate(lang, 'social.time.inHours', { count: Math.round(diff / 3_600_000) });
  return translatePlural(lang, 'social.time.inDays', Math.round(diff / DAY));
}

export function fullDate(iso: string, lang: Lang, timeZone?: string): string {
  return new Intl.DateTimeFormat(localeTag(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(new Date(iso));
}
