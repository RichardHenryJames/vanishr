import type { EventCard } from '@irl/shared';
import { api } from '@/api/client';
import { requireSignIn } from '@/auth/gate';
import { track } from '@/analytics/track';
import { maybeAskForPush } from '@/push/push';
import { tNow } from '@/i18n/useT';
import { createStore } from '@/state/createStore';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';

/** Optimistic overrides shared by every card showing the same event; rolled back (with a Retry toast) if the server says no. */
const overrides = createStore<{ saved: Record<string, boolean>; going: Record<string, boolean> }>({ saved: {}, going: {} });

export function resetEventOverrides() {
  overrides.set({ saved: {}, going: {} });
}

async function apply(kind: 'saved' | 'going', event: EventCard, next: boolean, previous: boolean) {
  const set = (value: boolean) => overrides.set((s) => ({ [kind]: { ...s[kind], [event.id]: value } }));
  set(next);
  if (kind === 'saved') track(next ? 'event_save' : 'event_unsave', { entityType: 'event', entityId: event.id });
  else if (next) track('event_going', { entityType: 'event', entityId: event.id });
  try {
    if (kind === 'saved') await (next ? api.events.save(event.id) : api.events.unsave(event.id));
    else await (next ? api.events.setAttendance(event.id, 'going') : api.events.clearAttendance(event.id));
    if (next) void maybeAskForPush();
  } catch {
    set(previous);
    haptics.error();
    showToast({
      message: tNow('errors.saveFailed'),
      icon: 'alert-circle',
      actionLabel: tNow('toast.retry'),
      onAction: () => void apply(kind, event, next, previous),
    });
  }
}

export function useEventActions(event: EventCard) {
  const savedOverride = overrides.use((s) => s.saved[event.id]);
  const goingOverride = overrides.use((s) => s.going[event.id]);
  const saved = savedOverride ?? event.me?.saved ?? false;
  const going = goingOverride ?? event.me?.attendance === 'going';
  const baseGoing = event.me?.attendance === 'going';
  return {
    saved,
    going,
    goingCount: event.goingCount + (going === baseGoing ? 0 : going ? 1 : -1),
    toggleSave: () => requireSignIn('save', () => void apply('saved', event, !saved, saved)),
    toggleGoing: () => requireSignIn('going', () => void apply('going', event, !going, going)),
  };
}
