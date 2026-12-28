'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from '@/components/providers/SessionProvider';
import { Dialog } from '@/components/ui/Dialog';
import { useT } from '@/i18n/client';
import { SignInPanel } from './SignInPanel';

interface AuthGateValue {
  /** True when signed in. Otherwise opens the sign-in dialog (with an optional reason) and returns false so the caller stops. */
  require: (reason?: string) => boolean;
  open: (reason?: string) => void;
}

const AuthGateContext = createContext<AuthGateValue | null>(null);

/** Signed-out taps on Save, Going and friends open a sign-in dialog in place instead of throwing the visitor to another page. */
export function AuthGateProvider({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const { t } = useT();
  const pathname = usePathname();
  const [reason, setReason] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const show = useCallback((why?: string) => {
    setReason(why ?? null);
    setOpen(true);
  }, []);

  const value = useMemo<AuthGateValue>(
    () => ({
      open: show,
      require: (why) => {
        if (status === 'authenticated') return true;
        show(why);
        return false;
      },
    }),
    [show, status],
  );

  return (
    <AuthGateContext.Provider value={value}>
      {children}
      {open ? (
        <Dialog open onClose={() => setOpen(false)} title={t('auth.modalTitle')} className="max-h-[90dvh] overflow-y-auto">
          <SignInPanel variant="modal" next={pathname} reason={reason ?? t('auth.reasonGeneric')} onDone={() => setOpen(false)} />
        </Dialog>
      ) : null}
    </AuthGateContext.Provider>
  );
}

export function useAuthGate(): AuthGateValue {
  const value = useContext(AuthGateContext);
  if (!value) throw new Error('useAuthGate must be used inside AuthGateProvider');
  return value;
}
