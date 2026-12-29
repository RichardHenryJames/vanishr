import { Overview } from '@/features/admin/Overview';
import { requireStaff } from '@/features/admin/server';

export default async function AdminPage() {
  await requireStaff('/admin');
  return <Overview />;
}
