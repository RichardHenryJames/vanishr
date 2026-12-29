'use client';

import type { AttendanceStatus, EventCard } from '@irl/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';

type Status = AttendanceStatus | null;

/**
 * Interested and Going are one choice (the API stores a single status). The change shows at once, the counts move with it, and a
 * failed request rolls back with a Retry toast.
 */
export function useAttendance(event: Pick<EventCard, 'id' | 'goingCount' | 'interestedCount' | 'me'>) {
  const { t } = useT();
  const gate = useAuthGate();
  const toast = useToast();
  const server: Status = event.me?.attendance ?? null;
  const [state, setState] = useState<{ base: Status; value: Status }>({ base: server, value: server });
  if (state.base !== server) setState({ base: server, value: server });
  const value = state.value;
  const latest = useRef(value);
  const again = useRef<(next: Status) => Promise<void>>(undefined);

  useEffect(() => {
    latest.current = value;
  }, [value]);

  const commit = useCallback(
    async (next: Status) => {
      const previous = latest.current;
      if (previous === next) return;
      latest.current = next;
      setState((s) => ({ ...s, value: next }));
      try {
        if (next) await browserApi().events.setAttendance(event.id, next);
        else await browserApi().events.clearAttendance(event.id);
        if (next === 'going' || previous === 'going') track('event_going', { entityType: 'event', entityId: event.id, props: { going: next === 'going' } });
        if (next === 'interested') track('event_interested', { entityType: 'event', entityId: event.id });
      } catch {
        latest.current = previous;
        setState((s) => ({ ...s, value: previous }));
        toast({ tone: 'error', title: t('going.errorToast'), action: { label: t('common.retry'), onClick: () => void again.current?.(next) } });
      }
    },
    [event.id, t, toast],
  );

  useEffect(() => {
    again.current = commit;
  }, [commit]);

  const request = (status: AttendanceStatus, pressed: boolean) => {
    if (!gate.require(t('auth.reasonGeneric'))) return;
    void commit(pressed ? status : null);
  };

  const shift = (status: AttendanceStatus) => Number(value === status) - Number(server === status);

  return {
    attendance: value,
    goingCount: Math.max(0, event.goingCount + shift('going')),
    interestedCount: Math.max(0, event.interestedCount + shift('interested')),
    request,
  };
}
