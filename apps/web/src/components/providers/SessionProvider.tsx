'use client';

import type { Me } from '@irl/shared';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { browserApi, resetBrowserApi } from '@/lib/api/browser';
import { acceptSession, bff, hasSessionHint, refreshSession } from '@/lib/session/client';
import type { SessionPayload } from '@/lib/session/types';

export type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

interface SessionValue {
  status: SessionStatus;
  user: Me | null;
  /** Call with the response of a BFF sign-in route. Stores the token, the user, and refreshes server components. */
  completeSignIn: (payload: SessionPayload) => void;
  signOut: () => Promise<void>;
  /** Replaces the cached user, e.g. after `PATCH /v1/me`. */
  setUser: (user: Me) => void;
  refreshUser: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ initialUser, hint, children }: { initialUser: Me | null; hint: boolean; children: ReactNode }) {
  const router = useRouter();
  const [user, setUserState] = useState<Me | null>(initialUser);
  const [status, setStatus] = useState<SessionStatus>(initialUser ? 'authenticated' : hint ? 'loading' : 'anonymous');
  const restored = useRef(false);

  // Server rendered a signed-out page but the browser holds a session: restore it once, then re-render the server components.
  useEffect(() => {
    if (initialUser || restored.current || !hint || !hasSessionHint()) return;
    restored.current = true;
    (async () => {
      try {
        const payload = await refreshSession(false);
        if (!payload) return setStatus('anonymous');
        const me = payload.user ?? (await browserApi().me.get());
        setUserState(me);
        setStatus('authenticated');
        router.refresh();
      } catch {
        setStatus('anonymous');
      }
    })();
  }, [hint, initialUser, router]);

  // The server is authoritative after every navigation that re-renders the layout (sign-in, sign-out, router.refresh()).
  const [serverUser, setServerUser] = useState(initialUser);
  if (serverUser !== initialUser) {
    setServerUser(initialUser);
    setUserState(initialUser);
    if (initialUser) setStatus('authenticated');
    else if (!hasSessionHint()) setStatus('anonymous');
  }

  const completeSignIn = useCallback(
    (payload: SessionPayload) => {
      acceptSession(payload);
      if (payload.user) {
        setUserState(payload.user);
        setStatus('authenticated');
      }
      router.refresh();
    },
    [router],
  );

  const signOut = useCallback(async () => {
    try {
      await bff<void>('/logout');
    } finally {
      acceptSession(null);
      resetBrowserApi();
      setUserState(null);
      setStatus('anonymous');
      router.replace('/');
      router.refresh();
    }
  }, [router]);

  const refreshUser = useCallback(async () => {
    const me = await browserApi().me.get();
    setUserState(me);
  }, []);

  const value = useMemo<SessionValue>(
    () => ({ status, user, completeSignIn, signOut, setUser: setUserState, refreshUser }),
    [status, user, completeSignIn, signOut, refreshUser],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
