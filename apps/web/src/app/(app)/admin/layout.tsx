import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminNav } from '@/features/admin/AdminNav';
import { getI18n } from '@/i18n/server';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('admin.nav.title'), robots: { index: false, follow: false } };
}

/** Each page does its own check (and returns 404); the layout only adds the section links for staff. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  const role = session?.user.role;
  return (
    <>
      {role === 'admin' || role === 'moderator' ? <AdminNav isAdmin={role === 'admin'} /> : null}
      {children}
    </>
  );
}
