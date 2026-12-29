import { Communities } from '@/features/admin/Communities';
import { requireStaff } from '@/features/admin/server';
import { oneOf, param, type SearchParams } from '@/lib/params';

export default async function AdminCommunitiesPage({ searchParams }: { searchParams: SearchParams }) {
  const [query] = await Promise.all([searchParams, requireStaff('/admin/communities')]);
  const status = oneOf(param(query.status), ['active', 'pending_review', 'hidden', 'removed']) ?? '';
  return <Communities key={status} initialStatus={status} />;
}
