import { useState } from 'react';
import { router } from 'expo-router';
import { api } from '@/api/client';
import { session } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { haptics } from '@/util/haptics';
import { DialogFrame } from '@/ui/Dialog';
import { Portal } from '@/ui/overlay';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { removeDataExport } from './exportData';

const WORD = 'DELETE';

/** Deleting an account needs the word typed out. Mount only while open. */
export function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  return (
    <Portal onRequestClose={onClose}>
      <Body onClose={onClose} />
    </Portal>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.me.deleteAccount();
    } catch {
      haptics.error();
      setBusy(false);
      setError(t('settings.deleteFailed'));
      return;
    }
    removeDataExport();
    onClose();
    await session.afterAccountDeletion();
    showToast({ message: t('settings.deleteDone'), icon: 'checkmark-circle' });
    router.replace('/home');
  };

  return (
    <DialogFrame
      title={t('settings.deleteAccount')}
      body={t('settings.deleteBody')}
      actions={[
        { label: busy ? t('settings.deleting') : t('settings.deleteConfirm'), variant: 'danger', disabled: typed.trim() !== WORD, loading: busy, onPress: () => void remove(), testID: 'delete-confirm' },
        { label: t('common.cancel'), variant: 'ghost', disabled: busy, onPress: onClose },
      ]}>
      <TextField
        testID="delete-input"
        label={t('settings.deleteConfirmHint')}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        error={error}
      />
    </DialogFrame>
  );
}
