'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/i18n/client';

interface Options {
  /** Server truth; the local value re-syncs whenever it changes. */
  initial: boolean;
  /** Performs the request. Throw to roll back. */
  commit: (next: boolean) => Promise<unknown>;
  /** Toast text when the request failed and the change was rolled back. */
  errorMessage: string;
  /** Called after a successful commit. */
  onCommitted?: (next: boolean) => void;
}

/**
 * Optimistic toggle (save, interested, going): the UI changes at once, the request follows, and a failure rolls the value back and
 * offers Retry in a toast. UX-BAR rule 1: nothing waits for the network to look responsive.
 */
export function useOptimisticToggle({ initial, commit, errorMessage, onCommitted }: Options) {
  const { t } = useT();
  const toast = useToast();
  const [state, setState] = useState({ base: initial, value: initial });
  if (state.base !== initial) setState({ base: initial, value: initial });
  const value = state.value;
  const [pending, setPending] = useState(false);
  const latest = useRef(value);
  const again = useRef<(next: boolean) => Promise<void>>(undefined);

  useEffect(() => {
    latest.current = value;
  }, [value]);

  const set = useCallback(
    async (next: boolean) => {
      const previous = latest.current;
      latest.current = next;
      setState((s) => ({ ...s, value: next }));
      setPending(true);
      try {
        await commit(next);
        onCommitted?.(next);
      } catch {
        latest.current = previous;
        setState((s) => ({ ...s, value: previous }));
        toast({ tone: 'error', title: errorMessage, action: { label: t('common.retry'), onClick: () => void again.current?.(next) } });
      } finally {
        setPending(false);
      }
    },
    [commit, errorMessage, onCommitted, t, toast],
  );

  useEffect(() => {
    again.current = set;
  }, [set]);

  return { value, set, pending, delta: value === initial ? 0 : value ? 1 : -1 };
}
