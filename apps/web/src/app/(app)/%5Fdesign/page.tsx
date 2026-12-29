import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DesignGallery } from '@/components/design/DesignGallery';
import { serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Design gallery', robots: { index: false, follow: false } };

/** `/_design` (folder `%5Fdesign`, since a leading underscore would make it private). Off in production unless enabled. */
export default function DesignPage() {
  if (!serverEnv().designGalleryEnabled) notFound();
  return <DesignGallery now={new Date().toISOString()} />;
}
