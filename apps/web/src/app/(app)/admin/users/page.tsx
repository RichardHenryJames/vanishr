import { requireStaff } from '@/features/admin/server';
import { Users } from '@/features/admin/Users';

export default async function AdminUsersPage() {
  const staff = await requireStaff('/admin/users');
  return <Users userId={staff.userId} isAdmin={staff.isAdmin} />;
}
