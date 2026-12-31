import { env } from '@/config/env';
import { webBase } from '@/linking/webBase';

export type LegalPage = 'privacy' | 'terms' | 'community-guidelines' | 'child-safety' | 'support' | 'credits';

/** Null when this build has nowhere to point, so the screen can say so instead of opening a broken link. */
export function legalUrl(page: LegalPage): string | null {
  if (page === 'privacy' && env.privacyUrl) return env.privacyUrl;
  if (page === 'terms' && env.termsUrl) return env.termsUrl;
  const base = webBase();
  return base ? `${base}/${page}` : null;
}
