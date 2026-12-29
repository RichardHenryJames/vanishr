'use client';

import { AlertCircle, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';

/** A titled group of fields on a card. */
export function FormSection({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('rounded-xl bg-raised p-5 shadow-card sm:p-6', className)}>
      <h2 id={id} className="text-subsection">
        {title}
      </h2>
      {hint ? <p className="mt-1 text-secondary text-fg-2">{hint}</p> : null}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/**
 * Every problem at once, at the top of the form: screen readers hear it, sighted people can tap a line to jump to the field
 * (fields carry `data-field`).
 */
export function ErrorSummary({ errors, serverError }: { errors: Record<string, string>; serverError?: string | null }) {
  const { tn } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const entries = Object.entries(errors);
  const signature = `${entries.map(([k, v]) => `${k}:${v}`).join('|')}|${serverError ?? ''}`;

  useEffect(() => {
    if (signature !== '|') ref.current?.focus();
  }, [signature]);

  if (entries.length === 0 && !serverError) return null;
  const jump = (field: string) => {
    const target = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`);
    target?.scrollIntoView({ block: 'center' });
    target?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
  };
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="rounded-card border-2 border-danger bg-danger-soft p-4 outline-none">
      <p className="flex items-center gap-2 text-body font-extrabold">
        <AlertCircle size={18} aria-hidden="true" className="text-danger" />
        {serverError ?? tn('social.common.fixErrors', entries.length)}
      </p>
      {entries.length > 0 ? (
        <ul className="mt-2 list-disc ps-6 text-secondary">
          {entries.map(([field, message]) => (
            <li key={field}>
              <button type="button" className="min-h-9 text-start underline underline-offset-2" onClick={() => jump(field)}>
                {message}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Big radio cards: each choice with a plain-language hint. */
export function ChoiceCards<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { id: T; title: string; hint?: string; icon?: LucideIcon }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const Icon = option.icon;
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.id)}
            className={cn('press flex min-h-16 items-start gap-3 rounded-card border-2 p-3 text-start transition-colors', active ? 'border-fg bg-accent-soft' : 'border-line bg-surface hover:bg-sunken')}
          >
            {Icon ? (
              <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', active ? 'bg-accent text-on-accent' : 'bg-sunken text-fg-2')}>
                <Icon size={16} aria-hidden="true" />
              </span>
            ) : null}
            <span className="min-w-0">
              <span className="block text-body font-extrabold">{option.title}</span>
              {option.hint ? <span className="block text-secondary text-fg-2">{option.hint}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
