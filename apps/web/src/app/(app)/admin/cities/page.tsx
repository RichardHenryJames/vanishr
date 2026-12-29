import { Cities } from '@/features/admin/Cities';
import { requireStaff } from '@/features/admin/server';

export default async function AdminCitiesPage() {
  await requireStaff('/admin/cities', { adminOnly: true });
  return <Cities />;
}
