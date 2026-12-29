import { Events } from '@/features/admin/Events';
import { requireStaff } from '@/features/admin/server';
import { oneOf, param, type SearchParams } from '@/lib/params';

export default async function AdminEventsPage({ searchParams }: { searchParams: SearchParams }) {
  const [query] = await Promise.all([searchParams, requireStaff('/admin/events')]);
  const view = oneOf(param(query.view), ['list', 'featured', 'duplicates']) ?? 'list';
  const status = oneOf(param(query.status), ['pending_review', 'published', 'rejected', 'removed', 'cancelled', 'completed', 'draft']) ?? 'pending_review';
  return <Events key={`${view}-${status}`} initialView={view} initialStatus={status} />;
}
