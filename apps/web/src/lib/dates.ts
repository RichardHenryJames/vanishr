import type { Lang } from '@irl/shared';

const LOCALES: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };

/** Local calendar date (YYYY-MM-DD) in a time zone. Dates in the API (`GoingDay.date`) are local dates in the venue's city. */
export function todayKey(timezone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const atNoonUtc = (key: string) => new Date(`${key}T12:00:00Z`);

/** `key` plus `days` calendar days. Pure string arithmetic, so it never drifts across daylight-saving changes. */
export function addDays(key: string, days: number): string {
  const d = atNoonUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `count` consecutive local dates starting today in the given time zone. */
export function buildDays(timezone: string, count = 14, now: Date = new Date()): string[] {
  const start = todayKey(timezone, now);
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

export interface DayParts {
  weekday: string;
  weekdayLong: string;
  day: string;
  month: string;
  /** Saturday or Sunday. */
  weekend: boolean;
}

export function dayParts(key: string, lang: Lang): DayParts {
  const date = atNoonUtc(key);
  const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALES[lang], { timeZone: 'UTC', ...options }).format(date);
  const dow = date.getUTCDay();
  return {
    weekday: fmt({ weekday: 'short' }),
    weekdayLong: fmt({ weekday: 'long' }),
    day: fmt({ day: 'numeric' }),
    month: fmt({ month: 'short' }),
    weekend: dow === 0 || dow === 6,
  };
}

/** "Saturday, 3 Jan" (or "Today"/"Tomorrow" via the supplied words) for sentences like "You're going on Saturday". */
export function dayPhrase(key: string, timezone: string, lang: Lang, words: { today: string; tomorrow: string }, now: Date = new Date()): string {
  const today = todayKey(timezone, now);
  if (key === today) return words.today;
  if (key === addDays(today, 1)) return words.tomorrow;
  const parts = dayParts(key, lang);
  return `${parts.weekdayLong}, ${parts.day} ${parts.month}`;
}
