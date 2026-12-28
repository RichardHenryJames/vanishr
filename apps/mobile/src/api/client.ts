import { Platform } from 'react-native';
import { createApiClient, type Lang, type TokenPair } from '@irl/shared';
import { env } from '@/config/env';
import { prefs } from '@/state/prefs';
import { secureTokens } from '@/storage/kv';

/** Access token lives in memory only; the refresh token is in the keystore (expo-secure-store). */
let accessToken: string | null = null;
let refreshToken: string | null = null;
let signedOutHandler: (() => void) | null = null;

export const tokens = {
  hasRefresh: () => refreshToken !== null,
  async loadFromKeystore() {
    refreshToken = await secureTokens.read();
    return refreshToken !== null;
  },
  clearMemory() {
    accessToken = null;
    refreshToken = null;
  },
  onSignedOut(handler: () => void) {
    signedOutHandler = handler;
  },
};

const TIMEOUT_MS = 20_000;

function pickFetch(): typeof fetch {
  // Both conditions are build-time constants: in a production build the branch (and the fixtures it requires) is removed by Metro.
  if (process.env.EXPO_PUBLIC_API_URL === 'mock' && process.env.EXPO_PUBLIC_APP_ENV !== 'production') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/dev/mockFetch').mockFetch as typeof fetch;
  }
  return fetch;
}

const baseFetch = pickFetch();

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const outer = init?.signal;
  if (outer) outer.addEventListener('abort', () => controller.abort());
  try {
    return await baseFetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

export const api = createApiClient({
  baseUrl: env.apiUrl,
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  fetchImpl: fetchWithTimeout,
  language: (): Lang => prefs.get().lang,
  getTokens: (): TokenPair | null => (refreshToken ? { accessToken: accessToken ?? '', refreshToken } : null),
  setTokens: async (pair) => {
    accessToken = pair?.accessToken ?? null;
    refreshToken = pair?.refreshToken ?? null;
    await secureTokens.write(refreshToken);
  },
  onSignedOut: () => signedOutHandler?.(),
});

export { ApiError } from '@irl/shared';
