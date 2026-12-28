import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Page title block: one `h1`, an optional supporting line and an actions slot. */
export function PageHeader({ title, subtitle, actions, className }: { title: string; subtitle?: string; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-5 flex items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="text-headline md:text-display">{title}</h1>
        {subtitle ? <p className="mt-1 text-body text-fg-2">{subtitle}</p> : null}
      </div>
      {actions}
    </div>
  );
}
