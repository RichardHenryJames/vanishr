import { appleAppSiteAssociation, linkFileResponse } from '@/lib/app-links';
import { serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export function GET() {
  const env = serverEnv();
  return linkFileResponse(appleAppSiteAssociation(env.appleTeamId, env.iosBundleId));
}
