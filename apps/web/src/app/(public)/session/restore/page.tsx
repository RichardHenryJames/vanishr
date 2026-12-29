import type { Metadata } from 'next';
import { RestoreSession } from '@/components/auth/RestoreSession';
import { param, type SearchParams } from '@/lib/params';
import { safeNext } from '@/lib/redirect';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RestorePage({ searchParams }: { searchParams: SearchParams }) {
  return <RestoreSession next={safeNext(param((await searchParams).next, 300), '/')} />;
}
