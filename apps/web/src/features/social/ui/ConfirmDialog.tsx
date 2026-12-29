'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useT } from '@/i18n/client';
import { useApiErrorText } from '../lib/errors';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: string;
  confirmLabel: string;
  danger?: boolean;
  /** Extra fields (for example a reason) above the buttons. */
  children?: ReactNode;
  disabled?: boolean;
  /** Resolve to close; reject to show the error and stay open. */
  onConfirm: () => Promise<unknown> | unknown;
}

/** Thrown by `onConfirm` when the fields inside the dialog already show what is wrong: stay open, add no message. */
export class InvalidFields extends Error {}

/** "Are you sure?" with a busy state and the server's answer shown in place when it refuses. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  return props.open ? <Inner {...props} /> : null;
}

function Inner({ onClose, title, body, confirmLabel, danger, children, disabled, onConfirm }: ConfirmDialogProps) {
  const { t } = useT();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e instanceof InvalidFields ? null : errorText(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={body}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} loadingLabel={t('common.loading')} disabled={disabled} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {error ? (
        <p role="alert" className="mt-3 text-secondary font-bold text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
