'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Buttons row. */
  actions?: ReactNode;
  className?: string;
}

/**
 * Modal dialog on the native `<dialog>`: the browser traps focus, makes the page inert, closes on Escape and restores focus to the
 * trigger. Backdrop click closes it. Used for confirmations (typed account deletion) and the sign-in modal.
 */
export function Dialog({ open, onClose, title, description, children, actions, className }: DialogProps) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      aria-describedby={description ? `${titleId}-d` : undefined}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className={cn('modal-panel relative rounded-xl bg-raised p-6 text-fg shadow-raised', className)}>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="absolute end-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-fg-2 hover:bg-sunken">
          <X size={20} aria-hidden="true" />
        </button>
        <h2 id={titleId} className="pe-10 text-section">
          {title}
        </h2>
        {description ? (
          <p id={`${titleId}-d`} className="mt-2 text-body text-fg-2">
            {description}
          </p>
        ) : null}
        {children ? <div className="mt-4">{children}</div> : null}
        {actions ? <div className="mt-6 flex flex-wrap justify-end gap-3">{actions}</div> : null}
      </div>
    </dialog>
  );
}
