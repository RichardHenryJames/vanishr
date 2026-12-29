import { jsonLdString } from '@/lib/seo';

/** Structured data for search engines. Renders nothing when there is nothing honest to say. */
export function JsonLd({ data }: { data: (Record<string, unknown> | null)[] }) {
  const items = data.filter((d): d is Record<string, unknown> => d !== null);
  if (items.length === 0) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(items) }} />;
}
