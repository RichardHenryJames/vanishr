import * as Notifications from 'expo-notifications';
import type { AuthResult, Me } from '@irl/shared';
import { ApiError } from '@irl/shared';
import { createStore } from '@/state/createStore';
import { prefs } from '@/state/prefs';
import { api, tokens } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { kv } from '@/storage/kv';
import { forgetGoogleAccount } from './providers';

export interface SessionState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: Me | null;
  /** One-shot message for the next sign-in screen (for example after a forced sign-out). */
  notice: string | null;
}

export const sessionStore = createStore<SessionState>({ status: 'loading', user: null, notice: null });

let refreshingUser: Promise<void> | null = null;

export const session = {
  get: sessionStore.get,
  use: sessionStore.use,

  /**
   * Reads the refresh token from the keystore. Returns as soon as the stored session is known, so the splash never waits for
   * the network; the profile then loads in the background (refreshing the access token on the way).
   */
  async bootstrap() {
    tokens.onSignedOut(() => {
      sessionStore.set({ status: 'signedOut', user: null, notice: 'forced' });
      resetUserQueries();
      void dropPushToken();
    });
    const has = await tokens.loadFromKeystore();
    if (!has) {
      sessionStore.set({ status: 'signedOut', user: null });
      return;
    }
    sessionStore.set({ status: 'signedIn', user: null });
    void session.refreshUser();
  },

  async refreshUser() {
    if (refreshingUser) return refreshingUser;
    refreshingUser = (async () => {
      try {
        const me = await api.me.get();
        session.adoptUser(me);
      } catch (error) {
        // Signed out only when the server refused the refresh token (the client then dropped it). A 401 while the refresh
        // could not be tried (server busy, network blip) keeps the session for the next attempt.
        if (error instanceof ApiError && error.status === 401 && !tokens.hasRefresh()) sessionStore.set({ status: 'signedOut', user: null });
        // Any other failure (offline, server down): stay signed in and retry on the next foreground or reconnect.
      } finally {
        refreshingUser = null;
      }
    })();
    return refreshingUser;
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

  /** Updates the cached profile after a change made through the API (settings, profile edit, onboarding). */
  setUser(me: Me) {
    if (sessionStore.get().status === 'signedIn') sessionStore.set({ user: me });
  },

  completeSignIn(result: AuthResult) {
    session.adoptUser(result.user);
    // Screens fetched while signed out now need the signed-in view (saved, going, friends).
    void queryClient.invalidateQueries();
    return result;
  },

  async signOut() {
    const pushToken = await kv.get<string | null>('pushToken', null);
    if (pushToken) {
      const removed = await api.me.removePushToken(pushToken).then(() => true, () => false);
      // Offline: make the device token itself invalid, so no more pushes for this account reach the phone.
      if (!removed) await Notifications.unregisterForNotificationsAsync().catch(() => undefined);
      await kv.remove('pushToken');
    }
    await session.endSession();
  },

  /** After the server deleted the account: forget the tokens without calling any signed-in endpoint. */
  async afterAccountDeletion() {
    await kv.remove('pushToken');
    prefs.resetAnonId();
    await session.endSession();
  },

  async endSession() {
    await forgetGoogleAccount();
    await api.auth.logout();
    tokens.clearMemory();
    sessionStore.set({ status: 'signedOut', user: null, notice: null });
    resetUserQueries();
  },

  clearNotice() {
    sessionStore.set({ notice: null });
  },
};

/** A revoked session cannot remove its push token from the server, so the device token is invalidated instead. */
async function dropPushToken() {
  if (!(await kv.get<string | null>('pushToken', null))) return;
  await Notifications.unregisterForNotificationsAsync().catch(() => undefined);
  await kv.remove('pushToken');
}

/** Drops everything fetched for the previous person and reloads what is on screen. Public reference data stays. */
function resetUserQueries() {
  void queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== 'meta' });
}

export const useSession = () => sessionStore.use((s) => s);
export const useIsSignedIn = () => sessionStore.use((s) => s.status === 'signedIn');
