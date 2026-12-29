import { dateKey, upcomingDates } from '@/util/dates';

/** Offset of a time zone from UTC at an instant, in ms. India (every launch city) is the fallback if Intl lacks parts. */
function offsetMs(instant: number, timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    const offset = local - Math.floor(instant / 1000) * 1000;
    return Number.isFinite(offset) ? offset : 330 * 60_000;
  } catch {
    return 330 * 60_000;
  }
}

/** UTC instant of 00:00 on a local calendar date (YYYY-MM-DD) in a time zone. */
export function zonedStartOfDay(date: string, timezone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - offsetMs(guess, timezone);
  return new Date(guess - offsetMs(first, timezone));
}

export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T12:00:00Z`);
  return new Date(at.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** [from, to) of one local date, for EventQuery. */
export function dayRange(date: string, timezone: string): { from: string; to: string } {
  return { from: zonedStartOfDay(date, timezone).toISOString(), to: zonedStartOfDay(addDays(date, 1), timezone).toISOString() };
}

export function todayKey(timezone: string): string {
  return upcomingDates(1, timezone)[0]!;
}

export { dateKey };
