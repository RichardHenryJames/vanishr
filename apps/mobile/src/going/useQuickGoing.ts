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

/** Optimistic answers shared by every card of a place, keyed by person, place and day. */
const overrides = createStore<{ going: Record<string, boolean> }>({ going: {} });

/** A change made elsewhere (venue page, "I'm going" form, profile) wins over what a card remembered. */
export function forgetQuickGoing(venueId: string) {
  overrides.set((s) => ({ going: Object.fromEntries(Object.entries(s.going).filter(([key]) => key.split(':')[1] !== venueId)) }));
}

const keyFor = (venueId: string, date: string) => `${sessionStore.get().user?.id ?? ''}:${venueId}:${date}`;

async function apply(venueId: string, date: string, next: boolean) {
  const write = (value: boolean) => overrides.set((s) => ({ going: { ...s.going, [keyFor(venueId, date)]: value } }));
  write(next);
  try {
    await (next ? api.venues.setGoing(venueId, { date }) : api.venues.clearGoing(venueId, date));
    track(next ? 'going_set' : 'going_cleared', { entityType: 'venue', entityId: venueId, surface: 'home' });
    if (next) {
      haptics.success();
      void maybeAskForPush();
    }
    void queryClient.invalidateQueries({ queryKey: ['venueGoing', venueId] });
    void queryClient.invalidateQueries({ queryKey: ['me'] });
    // Stale, not refetched at once: the cards must not reshuffle under the finger.
    void queryClient.invalidateQueries({ queryKey: ['home'], refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: ['hangouts'], refetchType: 'none' });
  } catch {
    write(!next);
    haptics.error();
    showToast({ message: tNow('errors.saveFailed'), icon: 'alert-circle', actionLabel: tNow('toast.retry'), onAction: () => void apply(venueId, date, next) });
  }
}

/** "I'm going" straight from a card: no form, the person's default visibility, rolled back with Retry if it fails. */
export function useQuickGoing(venueId: string, date: string, initial: boolean) {
  const userId = sessionStore.use((s) => s.user?.id ?? '');
  const override = overrides.use((s) => s.going[`${userId}:${venueId}:${date}`]);
  const going = override ?? initial;
  return {
    going,
    delta: Number(going) - Number(initial),
    toggle: () => requireSignIn('going', () => void apply(venueId, date, !going)),
  };
}
