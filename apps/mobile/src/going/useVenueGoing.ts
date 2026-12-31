import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GoingDay, VenueGoing, Visibility3 } from '@irl/shared';
import { api } from '@/api/client';
import { requireSignIn } from '@/auth/gate';
import { track } from '@/analytics/track';
import { maybeAskForPush } from '@/push/push';
import { tNow } from '@/i18n/useT';
import { showToast } from '@/ui/Toast';
import { haptics } from '@/util/haptics';
import { forgetQuickGoing } from './useQuickGoing';

/** Optimistic day update: the person appears in (or leaves) the count at once. */
export function applyGoing(going: VenueGoing, date: string, visibility: Visibility3 | null): VenueGoing {
  return {
    ...going,
    days: going.days.map((d: GoingDay) => {
      if (d.date !== date) return d;
      const had = d.mine !== null;
      const has = visibility !== null;
      return {
        ...d,
        count: Math.max(0, d.count + (has === had ? 0 : has ? 1 : -1)),
        mine: has ? { date, window: d.mine?.window ?? null, note: d.mine?.note ?? null, visibility } : null,
      };
    }),
  };
}

/** A write returns its own window of days; merge it so the days on screen keep their range. */
export function mergeGoing(current: VenueGoing | undefined, next: VenueGoing): VenueGoing {
  if (!current) return next;
  return { ...current, days: current.days.map((d) => next.days.find((n) => n.date === d.date) ?? d) };
}

export function useVenueGoing(venueId: string | undefined, range: { from?: string; days: number } = { days: 14 }) {
  const client = useQueryClient();
  const key = ['venueGoing', venueId, range.from ?? null, range.days];
  const query = useQuery({ queryKey: key, queryFn: () => api.venues.going(venueId!, range), enabled: Boolean(venueId) });

  const mutation = useMutation({
    mutationFn: ({ date, visibility }: { date: string; visibility: Visibility3 | null }) =>
      visibility ? api.venues.setGoing(venueId!, { date, visibility }) : api.venues.clearGoing(venueId!, date),
    onMutate: async ({ date, visibility }) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<VenueGoing>(key);
      if (previous) client.setQueryData(key, applyGoing(previous, date, visibility));
      return { previous };
    },
    onSuccess: (data, { visibility }) => {
      client.setQueryData<VenueGoing>(key, (current) => mergeGoing(current, data));
      forgetQuickGoing(venueId!);
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['home'] });
      void client.invalidateQueries({ queryKey: ['hangouts'] });
      if (visibility) {
        haptics.success();
        void maybeAskForPush();
      }
      track(visibility ? 'going_set' : 'going_cleared', { entityType: 'venue', entityId: venueId });
    },
    onError: (_error, variables, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
      haptics.error();
      showToast({ message: tNow('errors.saveFailed'), icon: 'alert-circle', actionLabel: tNow('toast.retry'), onAction: () => mutation.mutate(variables) });
    },
  });

  return {
    days: query.data?.days,
    loading: query.isPending && !query.isPaused,
    error: query.isError || (query.isPaused && !query.data),
    refetch: () => query.refetch(),
    set: (date: string, visibility: Visibility3) => requireSignIn('going', () => mutation.mutate({ date, visibility })),
    clear: (date: string) => requireSignIn('going', () => mutation.mutate({ date, visibility: null })),
  };
}
