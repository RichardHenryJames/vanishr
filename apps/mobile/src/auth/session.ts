import type { AuthResult, Me } from '@irl/shared';
import { ApiError } from '@irl/shared';
import { createStore } from '@/state/createStore';
import { prefs } from '@/state/prefs';
import { api, tokens } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { kv } from '@/storage/kv';

export interface SessionState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: Me | null;
  /** One-shot message for the next sign-in screen (for example after a forced sign-out). */
  notice: string | null;
}

export const sessionStore = createStore<SessionState>({ status: 'loading', user: null, notice: null });

export const session = {
  get: sessionStore.get,
  use: sessionStore.use,

  /** Reads the refresh token from the keystore and, if there is one, loads the profile (refreshing the access token on the way). */
  async bootstrap() {
    tokens.onSignedOut(() => {
      sessionStore.set({ status: 'signedOut', user: null, notice: 'forced' });
      queryClient.clear();
    });
    const has = await tokens.loadFromKeystore();
    if (!has) {
      sessionStore.set({ status: 'signedOut', user: null });
      return;
    }
    sessionStore.set({ status: 'signedIn', user: null });
    await session.refreshUser();
  },

  async refreshUser() {
    try {
      const me = await api.me.get();
      session.adoptUser(me);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) sessionStore.set({ status: 'signedOut', user: null });
      // Any other failure (offline, server down): stay signed in and retry on the next foreground or reconnect.
    }
  },

  adoptUser(me: Me) {
    sessionStore.set({ status: 'signedIn', user: me, notice: null });
    // The server is the source of truth for a signed-in person's language, city and onboarding state.
    const patch: Parameters<typeof prefs.update>[0] = { lang: me.locale };
    if (me.onboardingDone) {
      patch.onboardingDone = true;
      patch.ageConfirmed = true;
      if (me.citySlug) patch.citySlug = me.citySlug;
      if (me.interestIds.length) patch.interestIds = me.interestIds;
    }
    prefs.update(patch);
    void session.pushLocalOnboarding(me);
  },

  /** A person who finished onboarding before signing in carries their choices to the new account. */
  async pushLocalOnboarding(me: Me) {
    const local = prefs.get();
    if (me.onboardingDone || !local.onboardingDone) return;
    try {
      if (local.interestIds.length) await api.me.setInterests(local.interestIds);
      const updated = await api.me.update({ onboardingDone: true });
      sessionStore.set({ user: updated });
    } catch {
      // Retried the next time the profile loads.
    }
  },

  completeSignIn(result: AuthResult) {
    session.adoptUser(result.user);
    return result;
  },

  async signOut() {
    const pushToken = await kv.get<string | null>('pushToken', null);
    if (pushToken) {
      await api.me.removePushToken(pushToken).catch(() => undefined);
      await kv.remove('pushToken');
    }
    await api.auth.logout();
    tokens.clearMemory();
    queryClient.clear();
    sessionStore.set({ status: 'signedOut', user: null, notice: null });
  },

  clearNotice() {
    sessionStore.set({ notice: null });
  },
};

export const useSession = () => sessionStore.use((s) => s);
export const useIsSignedIn = () => sessionStore.use((s) => s.status === 'signedIn');
