import { requireStaff } from '@/features/admin/server';
import { Venues } from '@/features/admin/Venues';
import { oneOf, param, type SearchParams } from '@/lib/params';

export default async function AdminVenuesPage({ searchParams }: { searchParams: SearchParams }) {
  const [query] = await Promise.all([searchParams, requireStaff('/admin/venues')]);
  const status = oneOf(param(query.status), ['active', 'pending_review', 'hidden']) ?? '';
  return <Venues key={status} initialStatus={status} />;
}
