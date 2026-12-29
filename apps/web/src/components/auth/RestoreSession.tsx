'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { useT } from '@/i18n/client';
import { signInHref } from '@/lib/redirect';
import { refreshSession } from '@/lib/session/client';

const GUARD_KEY = 'irl_restore';

/** True when this tab already restored for the same target moments ago: the server still refuses, so stop instead of looping. */
function alreadyTried(next: string): boolean {
  try {
    const [path, at] = (sessionStorage.getItem(GUARD_KEY) ?? '').split('|');
    sessionStorage.setItem(GUARD_KEY, `${next}|${Date.now()}`);
    return path === next && Date.now() - Number(at) < 10_000;
  } catch {
    return false;
  }
}

/**
 * The server could not read a signed-in user but the browser still holds a refresh token: rotate it once through the BFF, then
 * reload the page the visitor wanted. A refusal goes to sign-in; a network problem offers a retry.
 */
export function RestoreSession({ next }: { next: string }) {
  const { t } = useT();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    refreshSession(true)
      .then((payload) => {
        if (cancelled) return;
        if (!payload) window.location.replace(signInHref(next));
        else if (attempt === 0 && alreadyTried(next)) setFailed(true);
        else window.location.replace(next);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [next, attempt]);

  if (failed) {
    return (
      <ErrorState
        offline
        action={
          <Button
            variant="secondary"
            onClick={() => {
              setFailed(false);
              setAttempt((a) => a + 1);
            }}
          >
            {t('common.retry')}
          </Button>
        }
      />
    );
  }
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-24">
      <span aria-hidden="true" className="h-12 w-12 rounded-full border-4 border-line border-t-accent [animation:ring-spin_0.9s_linear_infinite]" />
      <p className="text-body font-bold">{t('auth.restoring')}</p>
    </div>
  );
}
