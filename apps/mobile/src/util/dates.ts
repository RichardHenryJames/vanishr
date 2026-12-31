import * as Localization from 'expo-localization';
import { dayLabel, formatEventWhen, type Lang } from '@irl/shared';
import { localeTag } from '@/i18n';

/** The phone's IANA time zone, for times that no city decides. */
export function deviceTimeZone(): string {
  return Localization.getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** YYYY-MM-DD of an instant in a time zone. */
export function dateKey(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** The next `count` local dates (YYYY-MM-DD) in the city's time zone, starting today. */
export function upcomingDates(count: number, timezone: string, now: Date = new Date()): string[] {
  const [y, m, d] = dateKey(now, timezone).split('-').map(Number) as [number, number, number];
  const base = Date.UTC(y, m - 1, d, 12);
  return Array.from({ length: count }, (_, i) => new Date(base + i * 86_400_000).toISOString().slice(0, 10));
}

export function isWeekend(date: string): boolean {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

export function dateParts(date: string, lang: Lang): { weekday: string; day: string; month: string; long: string } {
  const at = new Date(`${date}T12:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(localeTag(lang), { ...o, timeZone: 'UTC' }).format(at);
  return { weekday: fmt({ weekday: 'short' }), day: fmt({ day: 'numeric' }), month: fmt({ month: 'short' }), long: fmt({ weekday: 'long', day: 'numeric', month: 'long' }) };
}

/** "Today · 7:30 pm" within a week, "Sat, 3 Jan · 7:30 pm" further out. */
export function eventWhen(startsAt: string | null, timezone: string, lang: Lang, now: Date = new Date()): string {
  if (!startsAt) return formatEventWhen(null, timezone, lang);
  const start = new Date(startsAt);
  const days = (start.getTime() - now.getTime()) / 86_400_000;
  if (days > 6 || days < -1) return formatEventWhen(startsAt, timezone, lang);
  const time = new Intl.DateTimeFormat(localeTag(lang), { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: timezone }).format(start);
  return `${dayLabel(startsAt, timezone, lang, now)} · ${time}`;
}

/** An undated suggestion: it gets an "Idea" badge instead of a date line. */
export function isIdea(event: { startsAt: string | null; confidence: string }): boolean {
  return !event.startsAt && event.confidence === 'suggestion';
}

/** The date line for an event card. Ideas have no date, so they show none (as on web). */
export function cardWhen(event: { startsAt: string | null; timezone: string; confidence: string }, lang: Lang): string {
  return isIdea(event) ? '' : eventWhen(event.startsAt, event.timezone, lang);
}
