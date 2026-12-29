import type { EventDetail } from '@irl/shared';

const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;

/** `20261231T183000Z` */
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** RFC 5545 line folding at 75 octets, without splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export type CalendarEvent = Pick<EventDetail, 'id' | 'title' | 'description' | 'startsAt' | 'endsAt' | 'timezone' | 'address' | 'locationName' | 'venue' | 'location' | 'status'>;

const placeOf = (event: CalendarEvent) => [event.venue?.name ?? event.locationName, event.address].filter(Boolean).join(', ');

function times(event: CalendarEvent): { start: Date; end: Date } | null {
  if (!event.startsAt) return null;
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : new Date(start.getTime() + DEFAULT_DURATION_MS);
  return { start, end };
}

/** The .ics file for one event, or null when it has no start time. */
export function buildIcs(event: CalendarEvent, url: string, now: Date = new Date()): string | null {
  const when = times(event);
  if (!when) return null;
  const description = [event.description?.slice(0, 1500), url].filter(Boolean).join('\n\n');
  const place = placeOf(event);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//IRL Around//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@irlaround`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(when.start)}`,
    `DTEND:${stamp(when.end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    place ? `LOCATION:${escapeText(place)}` : null,
    event.location ? `GEO:${event.location.lat};${event.location.lng}` : null,
    `URL:${url}`,
    event.status === 'cancelled' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter((line): line is string => line !== null);
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

export function googleCalendarUrl(event: CalendarEvent, url: string): string | null {
  const when = times(event);
  if (!when) return null;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(when.start)}/${stamp(when.end)}`,
    details: url,
    location: placeOf(event),
    ctz: event.timezone,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
