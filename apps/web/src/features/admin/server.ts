import 'server-only';
import { notFound } from 'next/navigation';
import { pageAuth } from '@/lib/session/server';

/**
 * Admin pages exist only for moderators and admins. Everyone else, signed in or not, gets the ordinary 404 so the dashboard isn't
 * advertised. The API checks the role again on every call.
 */
export async function requireStaff(path: string, { adminOnly = false }: { adminOnly?: boolean } = {}) {
  const auth = await pageAuth(path);
  if (auth.kind === 'unavailable') throw new Error('api-unavailable');
  if (auth.kind !== 'signed-in') notFound();
  const { role, id } = auth.session.user;
  if (role === 'user' || (adminOnly && role !== 'admin')) notFound();
  return { userId: id, isAdmin: role === 'admin' };
}
