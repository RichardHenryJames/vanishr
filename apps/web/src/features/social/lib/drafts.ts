'use client';

import { newIdempotencyKey } from '@irl/shared';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const PREFIX = 'irl_draft_';
const subscribeNever = () => () => undefined;

/** False during server rendering and the first client render, so drafts read from storage never cause a hydration mismatch. */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribeNever, () => true, () => false);
}

interface Stored<T> {
  value: T;
  /** Idempotency key of the last submitted payload and that payload, so retries reuse the key and edits get a new one. */
  sent?: { key: string; payload: string };
}

function read<T>(key: string): Stored<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Stored<T>) : null;
  } catch {
    return null;
  }
}

/**
 * A form draft kept on this device (and per account), so it survives navigation and reloads. Use only inside components rendered
 * on the client (see `useIsClient`).
 */
export function useDraft<T extends object>(key: string, initial: () => T) {
  const [state, setState] = useState(() => {
    const saved = read<T>(key);
    return { value: saved ? { ...initial(), ...saved.value } : initial(), sent: saved?.sent, restored: Boolean(saved), dirty: Boolean(saved) };
  });
  const cleared = useRef(false);

  useEffect(() => {
    if (!state.dirty || cleared.current) return;
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify({ value: state.value, sent: state.sent } satisfies Stored<T>));
    } catch {
      // Storage can be full or blocked; the form still works.
    }
  }, [key, state]);

  const patch = useCallback((change: Partial<T>) => {
    cleared.current = false;
    setState((s) => ({ ...s, value: { ...s.value, ...change }, dirty: true }));
  }, []);

  const clear = useCallback(() => {
    cleared.current = true;
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      // ignore
    }
  }, [key]);

  const reset = useCallback(() => {
    clear();
    setState({ value: initial(), sent: undefined, restored: false, dirty: false });
  }, [clear, initial]);

  const keyFor = useCallback(
    (payload: unknown) => {
      const text = JSON.stringify(payload);
      if (state.sent?.payload === text) return state.sent.key;
      const sent = { key: newIdempotencyKey(), payload: text };
      setState((s) => ({ ...s, sent, dirty: true }));
      return sent.key;
    },
    [state.sent],
  );

  return { value: state.value, patch, clear, reset, keyFor, restored: state.restored };
}
