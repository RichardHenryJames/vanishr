import { Reports } from '@/features/admin/Reports';
import { requireStaff } from '@/features/admin/server';

export default async function AdminReportsPage() {
  await requireStaff('/admin/reports');
  return <Reports />;
}
