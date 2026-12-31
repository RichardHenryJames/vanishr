import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface SectionHeaderProps {
  title: string;
  subtitle?: string | null;
  /** Link target for "See all". The arrow nudges forward when the pointer hovers the header. */
  seeAllHref?: string | null;
  seeAllLabel?: string;
  /** Heading level. Section headings are h2 by default. */
  as?: 'h1' | 'h2' | 'h3';
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, subtitle, seeAllHref, seeAllLabel, as: Tag = 'h2', action, className }: SectionHeaderProps) {
  return (
    <div className={cn('group/sh mb-3 flex items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <Tag className="text-section text-fg">{title}</Tag>
        {subtitle ? <p className="mt-0.5 text-secondary text-fg-2">{subtitle}</p> : null}
      </div>
      {action}
      {seeAllHref && seeAllLabel ? (
        <Link prefetch={false} href={seeAllHref} className="press -me-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control px-2 text-meta font-extrabold text-fg hover:bg-sunken">
          {seeAllLabel}
          <ArrowRight size={16} aria-hidden="true" className="transition-transform duration-300 [transition-timing-function:var(--ease-bouncy)] group-hover/sh:translate-x-1 group-focus-within/sh:translate-x-1 rtl:rotate-180" />
        </Link>
      ) : null}
    </div>
  );
}
