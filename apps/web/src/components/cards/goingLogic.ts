import type { GoingDay, GoingEntry, UserSummary, VenueGoing, Visibility3 } from '@irl/shared';
import type { DateStripDay } from '@/components/motion/DateStrip';

export const GOING_DAYS = 14;

export function emptyDay(date: string): GoingDay {
  return { date, count: 0, friends: [], people: [], mine: null };
}

export function dayOf(data: VenueGoing | undefined | null, date: string): GoingDay {
  return data?.days.find((d) => d.date === date) ?? emptyDay(date);
}

/** Date strip chips for the given dates, filled from the API response (days the API omitted are empty). */
export function stripDays(dates: string[], data: VenueGoing | undefined | null): DateStripDay[] {
  return dates.map((date) => {
    const day = dayOf(data, date);
    const people = [...day.friends, ...day.people.filter((p) => !day.friends.some((f) => f.id === p.id))];
    return { date, count: day.count, people, mine: day.mine !== null };
  });
}

export interface PeopleList {
  friends: UserSummary[];
  others: UserSummary[];
  /** People counted in the total but not listed (private, or followers-only and not following the viewer). */
  hidden: number;
}

/**
 * Who to list for a day: friends first, then other visible people (never twice), and how many going people are not shown.
 */
export function peopleFor(day: GoingDay, me: Pick<UserSummary, 'id'> | null): PeopleList {
  const friends = day.friends.filter((u) => u.id !== me?.id);
  const others = day.people.filter((u) => u.id !== me?.id && !friends.some((f) => f.id === u.id));
  // The viewer, when going, is shown as their own "You" row, so they are never part of the hidden remainder.
  const shown = friends.length + others.length + (day.mine ? 1 : 0);
  return { friends, others, hidden: Math.max(0, day.count - shown) };
}

/**
 * The optimistic result of setting (`entry`) or clearing (`null`) the viewer's plan for one day. Counts follow the API's rules: the
 * total includes every visibility, and the viewer appears in `people` only when the entry is public.
 */
export function withMyEntry(data: VenueGoing, date: string, entry: GoingEntry | null, me: UserSummary | null): VenueGoing {
  const hasDay = data.days.some((d) => d.date === date);
  const days = hasDay ? data.days : [...data.days, emptyDay(date)].sort((a, b) => a.date.localeCompare(b.date));
  return {
    ...data,
    days: days.map((day) => {
      if (day.date !== date) return day;
      const wasGoing = day.mine !== null;
      const people = day.people.filter((p) => p.id !== me?.id);
      const showMe = entry !== null && entry.visibility === 'public' && me;
      return {
        ...day,
        mine: entry,
        count: Math.max(0, day.count + (entry ? (wasGoing ? 0 : 1) : wasGoing ? -1 : 0)),
        people: showMe ? [me, ...people] : people,
      };
    }),
  };
}

export const VISIBILITIES: Visibility3[] = ['followers', 'public', 'private'];

export function isVisibility(value: unknown): value is Visibility3 {
  return value === 'public' || value === 'followers' || value === 'private';
}

/** "Make it a plan" target: the plan composer pre-filled with this place and day. */
export function makePlanHref(venueId: string, date: string): string {
  return `/create?type=plan&venue=${encodeURIComponent(venueId)}&date=${encodeURIComponent(date)}`;
}
