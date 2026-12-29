import type { MetaResponse } from '@irl/shared';
import { queryClient } from '@/api/queryClient';
import { env } from '@/config/env';

/** Base URL of the public web app: the build setting first, then what the server says, then the App Links host. */
export function webBase(): string {
  const fromServer = queryClient.getQueryData<MetaResponse>(['meta'])?.webBaseUrl?.replace(/\/+$/, '');
  return env.webBaseUrl || fromServer || (env.webHost ? `https://${env.webHost}` : '');
}
