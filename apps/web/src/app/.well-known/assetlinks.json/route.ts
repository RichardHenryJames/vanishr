import { assetLinks, linkFileResponse } from '@/lib/app-links';
import { serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export function GET() {
  const env = serverEnv();
  return linkFileResponse(assetLinks(env.androidPackage, env.androidCertSha256));
}
