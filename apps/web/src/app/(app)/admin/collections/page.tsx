import { Collections } from '@/features/admin/Collections';
import { requireStaff } from '@/features/admin/server';

export default async function AdminCollectionsPage() {
  await requireStaff('/admin/collections');
  return <Collections />;
}
