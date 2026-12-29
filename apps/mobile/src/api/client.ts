import { Platform } from 'react-native';
import { createApiClient, type AuthResult, type Lang, type TokenPair } from '@irl/shared';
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
    const response = await baseFetch(input, { ...init, signal: controller.signal });
    // The shared client signs out on any failed refresh; a busy or broken server must not do that.
    if (String(input).endsWith('/v1/auth/refresh') && (response.status === 429 || response.status >= 500)) {
      throw new Error(`refresh unavailable (${response.status})`);
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
};

let priming: Promise<void> | null = null;

/**
 * At cold start only the refresh token exists. Without an access token, public lists would come back anonymous (no saved,
 * going or friends), so the first signed-in request renews it once, and every other request waits for that.
 */
function primeAccessToken(): Promise<void> {
  if (accessToken || !refreshToken) return Promise.resolve();
  priming ??= (async () => {
    try {
      const response = await fetchWithTimeout(`${env.apiUrl}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (response.ok) {
        const result = (await response.json()) as AuthResult;
        await storeTokens(result);
      } else if (response.status === 400 || response.status === 401) {
        await storeTokens(null);
        signedOutHandler?.();
      }
    } catch {
      // Offline or the server is down: requests go out as they are and the session is kept.
    } finally {
      priming = null;
    }
  })();
  return priming;
}

async function storeTokens(pair: TokenPair | null) {
  accessToken = pair?.accessToken ?? null;
  refreshToken = pair?.refreshToken ?? null;
  await secureTokens.write(refreshToken);
}

export const api = createApiClient({
  baseUrl: env.apiUrl,
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  fetchImpl: fetchWithTimeout,
  language: (): Lang => prefs.get().lang,
  getTokens: async (): Promise<TokenPair | null> => {
    await primeAccessToken();
    return refreshToken ? { accessToken: accessToken ?? '', refreshToken } : null;
  },
  setTokens: storeTokens,
  onSignedOut: () => signedOutHandler?.(),
});

export { ApiError } from '@irl/shared';
