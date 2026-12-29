import { notFound } from 'next/navigation';
import { requireStaff } from '@/features/admin/server';
import { EventComposer } from '@/features/social/create/EventComposer';
import { isUuid } from '@/lib/params';

export default async function AdminEditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await requireStaff(`/admin/events/${id}`);
  return <EventComposer key={id} editId={id} staff />;
}
