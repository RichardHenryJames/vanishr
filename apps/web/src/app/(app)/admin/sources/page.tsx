import { requireStaff } from '@/features/admin/server';
import { Sources } from '@/features/admin/Sources';

export default async function AdminSourcesPage() {
  await requireStaff('/admin/sources');
  return <Sources />;
}
