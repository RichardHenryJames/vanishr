import type { NextRequest } from 'next/server';
import { authProxy, pick } from '@/lib/session/route-helpers';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
  return authProxy(
    req,
    '/v1/auth/google',
    (b) => {
      const idToken = pick.string(b.idToken, 4096);
      return idToken ? { idToken, referralCode: pick.string(b.referralCode, 40), adultConfirmed: pick.adult(b.adultConfirmed) } : null;
    },
    'session',
  );
}
