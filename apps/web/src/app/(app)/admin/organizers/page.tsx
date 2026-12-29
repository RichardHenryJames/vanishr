import { Organizers } from '@/features/admin/Organizers';
import { requireStaff } from '@/features/admin/server';

export default async function AdminOrganizersPage() {
  await requireStaff('/admin/organizers');
  return <Organizers />;
}
