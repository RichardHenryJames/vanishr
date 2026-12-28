import type { NextRequest } from 'next/server';
import { authProxy, pick } from '@/lib/session/route-helpers';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
  return authProxy(
    req,
    '/v1/auth/apple',
    (b) => {
      const identityToken = pick.string(b.identityToken, 4096);
      return identityToken
        ? { identityToken, fullName: pick.string(b.fullName, 120), referralCode: pick.string(b.referralCode, 40), adultConfirmed: pick.adult(b.adultConfirmed) }
        : null;
    },
    'session',
  );
}
