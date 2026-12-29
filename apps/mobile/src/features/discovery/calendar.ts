import { createEventInCalendarAsync } from 'expo-calendar/legacy';
import type { EventDetail } from '@irl/shared';
import { tNow } from '@/i18n/useT';
import { showToast } from '@/ui/Toast';

const TWO_HOURS = 2 * 60 * 60_000;

/** Opens the phone's own "new event" screen, so no calendar permission is needed. */
export async function addToCalendar(event: EventDetail, url: string) {
  if (!event.startsAt) return;
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : new Date(start.getTime() + TWO_HOURS);
  try {
    await createEventInCalendarAsync({
      title: event.title,
      startDate: start,
      endDate: end,
      timeZone: event.timezone,
      location: [event.venue?.name ?? event.locationName, event.address].filter(Boolean).join(', '),
      notes: [url, event.description].filter(Boolean).join('\n\n'),
    });
  } catch {
    showToast({ message: tNow('discovery.event.calendarFailed'), icon: 'alert-circle' });
  }
}
