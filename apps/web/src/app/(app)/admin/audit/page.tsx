import { Audit } from '@/features/admin/Audit';
import { requireStaff } from '@/features/admin/server';

export default async function AdminAuditPage() {
  await requireStaff('/admin/audit');
  return <Audit />;
}
