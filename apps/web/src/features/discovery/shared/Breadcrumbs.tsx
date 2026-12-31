import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

export interface Crumb {
  name: string;
  path: string;
}

/** Visible breadcrumb trail (from tablets up; phones have the back button); the same items feed the BreadcrumbList JSON-LD. */
export function Breadcrumbs({ items, label }: { items: Crumb[]; label: string }) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-4 mb-3 hidden overflow-x-auto px-4 sm:block md:mx-0 md:px-0">
      <ol className="flex items-center gap-1 whitespace-nowrap text-caption font-bold text-fg-2">
        {items.map((item, i) => (
          <li key={`${item.path}-${i}`} className="flex items-center gap-1">
            {i > 0 ? <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-fg-3 rtl:rotate-180" /> : null}
            {i === items.length - 1 ? (
              <span aria-current="page" className="max-w-[16rem] truncate text-fg">
                {item.name}
              </span>
            ) : (
              <Link href={item.path} className="inline-flex min-h-8 items-center rounded-xs hover:text-fg hover:underline">
                {item.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
