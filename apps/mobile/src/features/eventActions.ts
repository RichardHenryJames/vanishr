import type { AttendanceStatus, EventCard } from '@irl/shared';
import { api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { requireSignIn } from '@/auth/gate';
import { sessionStore } from '@/auth/session';
import { track } from '@/analytics/track';
import { maybeAskForPush } from '@/push/push';
import { tNow } from '@/i18n/useT';
import { createStore } from '@/state/createStore';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';

/**
 * Optimistic overrides shared by every card showing the same event; rolled back (with a Retry toast) if the server says no.
 * Keys include the signed-in person so nothing leaks between accounts.
 */
const overrides = createStore<{ saved: Record<string, boolean>; attendance: Record<string, AttendanceStatus | null> }>({ saved: {}, attendance: {} });

export function resetEventOverrides() {
  overrides.set({ saved: {}, attendance: {} });
}

const keyFor = (eventId: string) => `${sessionStore.get().user?.id ?? ''}:${eventId}`;

type Change = { kind: 'saved'; next: boolean; previous: boolean } | { kind: 'attendance'; next: AttendanceStatus | null; previous: AttendanceStatus | null };

async function apply(change: Change, event: EventCard) {
  const key = keyFor(event.id);
  const write = (value: boolean | AttendanceStatus | null) =>
    overrides.set((s) =>
      change.kind === 'saved' ? { saved: { ...s.saved, [key]: value as boolean } } : { attendance: { ...s.attendance, [key]: value as AttendanceStatus | null } },
    );
  write(change.next);
  if (change.kind === 'saved') track(change.next ? 'event_save' : 'event_unsave', { entityType: 'event', entityId: event.id });
  else if (change.next) track(change.next === 'going' ? 'event_going' : 'event_interested', { entityType: 'event', entityId: event.id });
  try {
    if (change.kind === 'saved') await (change.next ? api.events.save(event.id) : api.events.unsave(event.id));
    else await (change.next ? api.events.setAttendance(event.id, change.next) : api.events.clearAttendance(event.id));
    void queryClient.invalidateQueries({ queryKey: ['me'] });
    void queryClient.invalidateQueries({ queryKey: ['attendees', event.id] });
    if (change.next) void maybeAskForPush();
  } catch {
    write(change.previous);
    haptics.error();
    showToast({
      message: tNow('errors.saveFailed'),
      icon: 'alert-circle',
      actionLabel: tNow('toast.retry'),
      onAction: () => void apply(change, event),
    });
  }
}

export function useEventActions(event: EventCard) {
  const userId = sessionStore.use((s) => s.user?.id ?? '');
  const key = `${userId}:${event.id}`;
  const savedOverride = overrides.use((s) => s.saved[key]);
  const attendanceOverride = overrides.use((s) => s.attendance[key]);
  const saved = savedOverride ?? event.me?.saved ?? false;
  const base = event.me?.attendance ?? null;
  const attendance = attendanceOverride === undefined ? base : attendanceOverride;
  const delta = (status: AttendanceStatus) => (attendance === base ? 0 : (attendance === status ? 1 : 0) - (base === status ? 1 : 0));
  const setAttendance = (next: AttendanceStatus | null) =>
    requireSignIn('going', () => void apply({ kind: 'attendance', next, previous: attendance }, event));
  return {
    saved,
    attendance,
    going: attendance === 'going',
    interested: attendance === 'interested',
    goingCount: Math.max(0, event.goingCount + delta('going')),
    interestedCount: Math.max(0, event.interestedCount + delta('interested')),
    toggleSave: () => requireSignIn('save', () => void apply({ kind: 'saved', next: !saved, previous: saved }, event)),
    toggleGoing: () => setAttendance(attendance === 'going' ? null : 'going'),
    toggleInterested: () => setAttendance(attendance === 'interested' ? null : 'interested'),
  };
}
