import 'server-only';
import { ApiError, createApiClient, type ApiClient, type Lang } from '@irl/shared';
import { serverEnv } from '@/lib/env';

export interface ServerApiOptions {
  /** Access token of the signed-in viewer. Personalised requests are never cached. */
  token?: string | null;
  lang?: Lang;
  /** Seconds to cache an anonymous GET in the Next data cache. `false` disables caching. Default 60. */
  revalidate?: number | false;
  tags?: string[];
  /** Forwarded so the API rate-limits the visitor and not the web container (see README, "Contract gaps"). */
  clientIp?: string | null;
}

/** A typed `@irl/shared` client for server components, route handlers and metadata functions. */
export function serverApi(options: ServerApiOptions = {}): ApiClient {
  const { token, lang, revalidate = 60, tags, clientIp } = options;
  const noStore = Boolean(token) || revalidate === false;
  return createApiClient({
    baseUrl: serverEnv().apiInternalUrl,
    platform: 'web',
    language: () => lang ?? 'en',
    getTokens: () => (token ? { accessToken: token, refreshToken: '' } : null),
    setTokens: () => undefined,
    fetchImpl: (input, init) => {
      const headers = new Headers(init?.headers);
      if (clientIp) headers.set('X-Forwarded-For', clientIp);
      const secret = serverEnv().apiProxySecret;
      if (secret) {
        headers.set('X-Irl-Proxy-Secret', secret);
        if (clientIp) headers.set('X-Irl-Client-Ip', clientIp);
      }
      const base = { ...init, headers };
      return fetch(input, noStore ? { ...base, cache: 'no-store' } : { ...base, next: { revalidate: revalidate as number, tags } });
    },
  });
}

export type Loaded<T> = { ok: true; data: T } | { ok: false; error: ApiError | Error; notFound: boolean; unavailable: boolean };

/** Runs an API call and turns failures into a value, so a page can render an honest error state instead of throwing. */
export async function load<T>(run: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    const err = error instanceof Error ? error : new Error('Request failed');
    const status = error instanceof ApiError ? error.status : 0;
    return { ok: false, error: err, notFound: status === 404, unavailable: !(error instanceof ApiError) || status >= 500 };
  }
}
