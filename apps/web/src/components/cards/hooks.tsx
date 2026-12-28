'use client';

import type { EventCard } from '@irl/shared';
import { Bookmark } from 'lucide-react';
import { BurstButton } from '@/components/motion/BurstButton';
import { useAuthGate } from '@/components/auth/AuthGate';
import { useT } from '@/i18n/client';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/api/browser';
import { useOptimisticToggle } from '@/lib/hooks/useOptimisticToggle';

/** Optimistic save for an event card. Signed-out taps open the sign-in dialog. */
export function useEventSave(event: Pick<EventCard, 'id' | 'saveCount' | 'me'>) {
  const { t } = useT();
  const gate = useAuthGate();
  const toggle = useOptimisticToggle({
    initial: event.me?.saved ?? false,
    commit: (next) => (next ? browserApi().events.save(event.id) : browserApi().events.unsave(event.id)),
    errorMessage: t('going.errorToast'),
    onCommitted: (next) => track(next ? 'event_save' : 'event_unsave', { entityType: 'event', entityId: event.id }),
  });
  return {
    saved: toggle.value,
    count: Math.max(0, event.saveCount + toggle.delta),
    request: (next: boolean) => {
      if (!gate.require(t('auth.reasonGeneric'))) return;
      void toggle.set(next);
    },
  };
}

/** Optimistic "going" for an event (the API's attendance endpoint). */
export function useEventGoing(event: Pick<EventCard, 'id' | 'goingCount' | 'me'>) {
  const { t } = useT();
  const gate = useAuthGate();
  const toggle = useOptimisticToggle({
    initial: event.me?.attendance === 'going',
    commit: (next) => (next ? browserApi().events.setAttendance(event.id, 'going') : browserApi().events.clearAttendance(event.id)),
    errorMessage: t('going.errorToast'),
    onCommitted: (next) => track('event_going', { entityType: 'event', entityId: event.id, props: { going: next } }),
  });
  return {
    going: toggle.value,
    count: Math.max(0, event.goingCount + toggle.delta),
    request: (next: boolean) => {
      if (!gate.require(t('auth.reasonGeneric'))) return;
      void toggle.set(next);
    },
  };
}

export function SaveEventButton({ event, surface = 'glass' }: { event: Pick<EventCard, 'id' | 'saveCount' | 'me'>; surface?: 'glass' | 'solid' }) {
  const { t } = useT();
  const save = useEventSave(event);
  return <BurstButton pressed={save.saved} onPressedChange={save.request} label={save.saved ? t('cards.unsaveEvent') : t('cards.saveEvent')} icon={Bookmark} surface={surface} />;
}
