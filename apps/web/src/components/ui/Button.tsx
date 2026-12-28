import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'press inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-bold transition-colors duration-200 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-press',
  secondary: 'bg-raised text-fg shadow-card hover:bg-sunken',
  ghost: 'text-fg hover:bg-sunken',
  danger: 'bg-danger text-on-dark hover:opacity-90',
  inverse: 'bg-inverse text-inverse-fg hover:opacity-90',
};

// Every size keeps a 44 px minimum hit area (`sm` pads the target with a pseudo-element instead of growing the visual).
const sizes: Record<ButtonSize, string> = {
  sm: 'relative min-h-9 px-3 text-meta before:absolute before:inset-x-0 before:-inset-y-1 before:content-[""]',
  md: 'min-h-11 px-5 text-button',
  lg: 'min-h-14 px-7 text-button',
};

export function buttonClass({ variant = 'primary', size = 'md', full, className }: { variant?: ButtonVariant; size?: ButtonSize; full?: boolean; className?: string }) {
  return cn(base, variants[variant], sizes[size], full && 'w-full', className);
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  loading?: boolean;
  /** Text read by screen readers while `loading`. */
  loadingLabel?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
}

type ButtonProps = CommonProps & Omit<ComponentProps<'button'>, 'children'> & { children?: ReactNode };

export function Button({ variant, size, full, loading, loadingLabel, leading, trailing, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass({ variant, size, full, className })} {...rest}>
      {loading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : leading}
      {children}
      {loading && loadingLabel ? <span className="sr-only">{loadingLabel}</span> : null}
      {!loading ? trailing : null}
    </button>
  );
}

type LinkButtonProps = Omit<CommonProps, 'loading' | 'loadingLabel'> & Omit<ComponentProps<typeof Link>, 'children'> & { children?: ReactNode };

export function LinkButton({ variant, size, full, leading, trailing, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={buttonClass({ variant, size, full, className })} {...rest}>
      {leading}
      {children}
      {trailing}
    </Link>
  );
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'aria-label'> & {
  /** Required: icon-only controls have no visible text. */
  label: string;
  variant?: 'plain' | 'raised' | 'glass';
  children: ReactNode;
};

export function IconButton({ label, variant = 'plain', className, children, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-200 disabled:opacity-50',
        variant === 'plain' && 'text-fg hover:bg-sunken',
        variant === 'raised' && 'bg-raised text-fg shadow-card hover:bg-sunken',
        variant === 'glass' && 'bg-scrim text-on-dark backdrop-blur-md hover:bg-fg',
        className,
      )}
      style={{ ['--press' as string]: 0.94 }}
      {...rest}
    >
      {children}
    </button>
  );
}
