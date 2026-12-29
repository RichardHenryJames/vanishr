import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** The multi-line twin of `TextInput`; works inside `Field`. */
export function TextArea({ className, rows = 4, ...rest }: ComponentProps<'textarea'>) {
  return (
    <textarea
      rows={rows}
      className={cn(
        'w-full resize-y rounded-control border border-line-strong bg-raised px-4 py-3 text-body text-fg placeholder:text-fg-3 transition-colors focus-visible:border-fg aria-[invalid=true]:border-danger',
        className,
      )}
      {...rest}
    />
  );
}
