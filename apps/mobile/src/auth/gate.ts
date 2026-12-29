import { router } from 'expo-router';
import { closeAllOverlays } from '@/ui/overlay';
import { sessionStore } from './session';

export type SignInReason = 'save' | 'going' | 'create' | 'follow' | 'generic';

let pending: (() => void) | null = null;

/** Runs `action` now when signed in; otherwise opens the "sign in to continue" sheet and runs it after a successful sign-in. */
export function requireSignIn(reason: SignInReason, action: () => void): boolean {
  if (sessionStore.get().status === 'signedIn') {
    action();
    return true;
  }
  pending = action;
  // An open sheet or dialog would otherwise stay on top of the sign-in screen.
  closeAllOverlays();
  router.push({ pathname: '/auth', params: { reason } });
  return false;
}

export function runPendingAction() {
  const action = pending;
  pending = null;
  action?.();
}

export function clearPendingAction() {
  pending = null;
}
