const stored = { token: 'r1' as string | null };

jest.mock('@/config/env', () => ({ env: { apiUrl: 'http://api.test' } }));
jest.mock('@/state/prefs', () => ({ prefs: { get: () => ({ lang: 'en' }) } }));
jest.mock('@/storage/kv', () => ({
  secureTokens: {
    read: async () => stored.token,
    write: async (value: string | null) => {
      stored.token = value;
    },
  },
}));

const reply = (status: number, body: unknown = {}) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body }) as unknown as Response;

async function start(refresh: () => Response) {
  jest.resetModules();
  stored.token = 'r1';
  const calls: { url: string; auth?: string }[] = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
    if (url.endsWith('/v1/auth/refresh')) return refresh();
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    return auth === 'Bearer a2' ? reply(200, { id: 'u1' }) : reply(401, { error: { code: 'unauthorized' } });
  }) as unknown as typeof fetch;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { api, tokens } = require('./client') as typeof import('./client');
  const signedOut = jest.fn();
  tokens.onSignedOut(signedOut);
  await tokens.loadFromKeystore();
  return { api, signedOut, calls };
}

describe('session refresh', () => {
  it('renews the access token before the first request and stores the rotated refresh token', async () => {
    const { api, calls } = await start(() => reply(200, { accessToken: 'a2', refreshToken: 'r2' }));
    await api.me.get();
    expect(calls.at(-1)?.auth).toBe('Bearer a2');
    expect(stored.token).toBe('r2');
  });

  it.each([429, 503])('keeps the person signed in when the server answers the refresh with %i', async (status) => {
    const { api, signedOut } = await start(() => reply(status));
    await expect(api.me.get()).rejects.toMatchObject({ status: 401 });
    expect(stored.token).toBe('r1');
    expect(signedOut).not.toHaveBeenCalled();
  });

  it('signs out when the server refuses the refresh token', async () => {
    const { api, signedOut } = await start(() => reply(401, { error: { code: 'unauthorized' } }));
    await expect(api.me.get()).rejects.toMatchObject({ status: 401 });
    expect(stored.token).toBeNull();
    expect(signedOut).toHaveBeenCalled();
  });
});
