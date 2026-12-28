import type { NextRequest } from 'next/server';
import { authProxy, pick } from '@/lib/session/route-helpers';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
  return authProxy(
    req,
    '/v1/auth/email/start',
    (b) => {
      const email = pick.string(b.email, 254);
      return email && email.includes('@') ? { email: email.trim() } : null;
    },
    'empty',
  );
}
