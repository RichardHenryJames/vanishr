import { addDays, todayKey } from '@/lib/dates';

export type EventTiming =
  | { kind: 'ended' }
  | { kind: 'live' }
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'days'; days: number }
  | { kind: 'none' };

/** An event without an end is treated as over six hours after it starts, as the API does. */
const DEFAULT_LENGTH_MS = 6 * 60 * 60 * 1000;

export function eventTiming(startsAt: string | null, endsAt: string | null, timezone: string, now: Date): EventTiming {
  if (!startsAt) return { kind: 'none' };
  const start = new Date(startsAt).getTime();
  const end = endsAt ? new Date(endsAt).getTime() : start + DEFAULT_LENGTH_MS;
  if (now.getTime() > end) return { kind: 'ended' };
  if (now.getTime() >= start) return { kind: 'live' };
  const today = todayKey(timezone, now);
  const day = todayKey(timezone, new Date(start));
  if (day === today) return { kind: 'today' };
  if (day === addDays(today, 1)) return { kind: 'tomorrow' };
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days > 0 && days <= 30 ? { kind: 'days', days } : { kind: 'none' };
}
