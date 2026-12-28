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
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => setValue(initial), [initial]);

  const set = useCallback(
    async (next: boolean) => {
      const previous = latest.current;
      setValue(next);
      setPending(true);
      try {
        await commit(next);
        onCommitted?.(next);
      } catch {
        setValue(previous);
        toast({ tone: 'error', title: errorMessage, action: { label: t('common.retry'), onClick: () => void set(next) } });
      } finally {
        setPending(false);
      }
    },
    [commit, errorMessage, onCommitted, t, toast],
  );

  return { value, set, pending, delta: value === initial ? 0 : value ? 1 : -1 };
}
