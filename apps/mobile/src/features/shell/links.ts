import { env } from '@/config/env';
import { queryClient } from '@/api/queryClient';
import type { MetaResponse } from '@irl/shared';

/** Base URL of the public web app: the build setting first, then what the server says, then the App Links host. */
export function webBase(): string {
  const fromServer = queryClient.getQueryData<MetaResponse>(['meta'])?.webBaseUrl?.replace(/\/+$/, '');
  return env.webBaseUrl || fromServer || (env.webHost ? `https://${env.webHost}` : '');
}

export type LegalPage = 'privacy' | 'terms' | 'community-guidelines' | 'child-safety' | 'support';

/** Null when this build has nowhere to point, so the screen can say so instead of opening a broken link. */
export function legalUrl(page: LegalPage): string | null {
  if (page === 'privacy' && env.privacyUrl) return env.privacyUrl;
  if (page === 'terms' && env.termsUrl) return env.termsUrl;
  const base = webBase();
  return base ? `${base}/${page}` : null;
}
