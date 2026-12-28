import type { NextRequest } from 'next/server';
import { authProxy, pick } from '@/lib/session/route-helpers';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
  return authProxy(
    req,
    '/v1/auth/email/verify',
    (b) => {
      const email = pick.string(b.email, 254);
      const code = pick.string(b.code, 12);
      if (!email || !code) return null;
      return { email: email.trim(), code: code.trim(), referralCode: pick.string(b.referralCode, 40), adultConfirmed: pick.adult(b.adultConfirmed) };
    },
    'session',
  );
}
