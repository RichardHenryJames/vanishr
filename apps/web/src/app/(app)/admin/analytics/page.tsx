import { Analytics } from '@/features/admin/Analytics';
import { requireStaff } from '@/features/admin/server';

export default async function AdminAnalyticsPage() {
  await requireStaff('/admin/analytics');
  return <Analytics />;
}
