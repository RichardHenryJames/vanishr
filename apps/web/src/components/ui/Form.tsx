'use client';

import { Check } from 'lucide-react';
import { cloneElement, isValidElement, useId, useRef, type ChangeEvent, type ClipboardEvent, type ComponentProps, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_PATTERN.test(value.trim());
}

interface FieldProps {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  optional?: string;
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; 'aria-required'?: boolean }>;
  className?: string;
}

/** Label, hint and error wiring (`for`, `aria-describedby`, `aria-invalid`) around one control. Errors are announced politely. */
export function Field({ label, hint, error, required, optional, children, className }: FieldProps) {
  const id = useId();
  const { t } = useT();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children) ? cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, 'aria-required': required || undefined }) : children;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-meta font-extrabold text-fg">
        {label}
        {required ? <span className="sr-only"> ({t('a11y.required')})</span> : null}
        {optional ? <span className="ms-1 font-semibold text-fg-3">({optional})</span> : null}
      </label>
      {control}
      {hint ? (
        <p id={`${id}-hint`} className="text-caption text-fg-2">
          {hint}
        </p>
      ) : null}
      <p id={`${id}-error`} role="alert" className={cn('text-caption font-bold text-danger', !error && 'sr-only')}>
        {error ?? ''}
      </p>
    </div>
  );
}

export function TextInput({ className, ...rest }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'min-h-12 w-full rounded-control border border-line-strong bg-raised px-4 text-body text-fg placeholder:text-fg-3 transition-colors focus-visible:border-fg aria-[invalid=true]:border-danger',
        className,
      )}
      {...rest}
    />
  );
}

export function Select({ className, children, ...rest }: ComponentProps<'select'>) {
  return (
    <select className={cn('min-h-12 w-full rounded-control border border-line-strong bg-raised px-4 text-body text-fg focus-visible:border-fg', className)} {...rest}>
      {children}
    </select>
  );
}

interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type' | 'onChange' | 'checked'> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
  error?: string | null;
}

/** 44 px checkbox row: the whole label is the target. */
export function Checkbox({ checked, onCheckedChange, children, error, className, ...rest }: CheckboxProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
        <span className="relative mt-0.5 inline-flex h-6 w-6 shrink-0">
          <input id={id} type="checkbox" checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined} className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-sm border-2 border-line-strong bg-raised transition-colors checked:border-accent checked:bg-accent aria-[invalid=true]:border-danger" {...rest} />
          <Check size={16} strokeWidth={3} aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto text-on-accent opacity-0 transition-opacity peer-checked:opacity-100" />
        </span>
        <span className="text-body text-fg">{children}</span>
      </label>
      {error ? (
        <p id={`${id}-e`} role="alert" className="ps-9 text-caption font-bold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
}

/** Labelled on/off switch (`role=switch`). The track is 44 px tall so it is an easy target. */
export function Switch({ checked, onCheckedChange, label, hint, disabled, className }: SwitchProps) {
  const id = useId();
  return (
    <div className={cn('flex min-h-14 items-center justify-between gap-4 py-2', className)}>
      <div className="min-w-0">
        <p id={`${id}-l`} className="text-body font-bold">
          {label}
        </p>
        {hint ? (
          <p id={`${id}-h`} className="text-caption text-fg-2">
            {hint}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={hint ? `${id}-h` : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className="relative inline-flex h-11 w-[68px] shrink-0 items-center justify-center rounded-full disabled:opacity-50"
      >
        <span className={cn('block h-8 w-14 rounded-full transition-colors duration-200', checked ? 'bg-accent' : 'bg-line-strong')} />
        <span className={cn('absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-raised shadow-card transition-[inset-inline-start] duration-300 [transition-timing-function:var(--ease-bouncy)]', checked ? 'start-[34px]' : 'start-[10px]')} />
      </button>
    </div>
  );
}

interface OtpProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  label: string;
  error?: boolean;
  disabled?: boolean;
  onComplete?: (value: string) => void;
}

/**
 * Six boxes for a one-time code. Accepts typing, backspace, arrow keys and pasting the whole code; the first box carries
 * `autocomplete="one-time-code"` so phones can offer the code from an email or SMS.
 */
export function OtpInput({ value, onChange, length = 6, label, error, disabled, onComplete }: OtpProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');
  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
    return clean;
  };

  const onInput = (i: number, e: ChangeEvent<HTMLInputElement>) => {
    const typed = e.target.value.replace(/\D/g, '');
    if (!typed) return;
    const next = commit(value.slice(0, i) + typed + value.slice(i + 1));
    focus(Math.min(i + typed.length, length - 1, next.length));
  };
  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) commit(value.slice(0, i) + value.slice(i + 1));
      else {
        commit(value.slice(0, Math.max(0, i - 1)) + value.slice(i));
        focus(i - 1);
      }
    } else if (e.key === 'ArrowLeft') focus(i - 1);
    else if (e.key === 'ArrowRight') focus(i + 1);
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const clean = commit(e.clipboardData.getData('text'));
    focus(Math.min(clean.length, length - 1));
  };

  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={digit}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={length}
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`${label} ${i + 1}/${length}`}
          aria-invalid={error || undefined}
          disabled={disabled}
          onChange={(e) => onInput(i, e)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={onPaste}
          onFocus={(e) => e.target.select()}
          className={cn('h-14 min-w-0 flex-1 rounded-control border border-line-strong bg-raised text-center text-headline text-fg tabular transition-colors focus-visible:border-fg aria-[invalid=true]:border-danger', digit && 'border-fg')}
        />
      ))}
    </div>
  );
}
