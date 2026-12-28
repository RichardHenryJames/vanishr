import { createApiClient, type ApiClient, type Lang } from '@irl/shared';
import { getRuntimeConfig } from '@/lib/config';
import { getAccessToken, refreshSession } from '@/lib/session/client';

let client: ApiClient | null = null;

function currentLang(): Lang {
  return typeof document !== 'undefined' && document.documentElement.lang === 'hi' ? 'hi' : 'en';
}

/** fetch that re-mints the access token once through the BFF when the API answers 401 to a signed-in request. */
const authAwareFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const sent = new Headers(init?.headers).has('Authorization');
  if (res.status !== 401 || !sent) return res;
  try {
    const next = await refreshSession(true);
    if (!next) return res;
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${next.accessToken}`);
    return fetch(input, { ...init, headers });
  } catch {
    return res;
  }
};

/**
 * The typed `@irl/shared` client for the browser. It talks to the API directly (the API must allow this origin through CORS) and
 * carries the in-memory access token. Refresh is handled by the BFF, never by the shared client (its `refreshToken` stays empty).
 */
export function browserApi(): ApiClient {
  client ??= createApiClient({
    baseUrl: getRuntimeConfig().apiUrl,
    platform: 'web',
    language: currentLang,
    getTokens: async () => {
      const token = await getAccessToken();
      return token ? { accessToken: token, refreshToken: '' } : null;
    },
    setTokens: () => undefined,
    fetchImpl: authAwareFetch,
  });
  return client;
}

export function resetBrowserApi(): void {
  client = null;
}
