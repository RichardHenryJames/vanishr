import { useState } from 'react';
import type { City } from '@irl/shared';
import { api, ApiError } from '@/api/client';
import { sessionStore } from '@/auth/session';
import { useT } from '@/i18n/useT';
import { haptics } from '@/util/haptics';
import { DialogFrame } from '@/ui/Dialog';
import { Portal } from '@/ui/overlay';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Takes an email for a coming-soon city. Mount only while open. */
export function WaitlistDialog({ city, name, onClose }: { city: City; name: string; onClose: () => void }) {
  return (
    <Portal onRequestClose={onClose}>
      <WaitlistBody city={city} name={name} onClose={onClose} />
    </Portal>
  );
}

function WaitlistBody({ city, name, onClose }: { city: City; name: string; onClose: () => void }) {
  const { t } = useT();
  const [email, setEmail] = useState(() => sessionStore.get().user?.email ?? '');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const address = email.trim();
    if (!EMAIL.test(address)) {
      haptics.warning();
      setError(t('auth.emailInvalid'));
      return;
    }
    setState('sending');
    setError(null);
    try {
      await api.meta.joinWaitlist(city.slug, address);
      haptics.success();
      setState('done');
    } catch (e) {
      haptics.error();
      setError(e instanceof ApiError && e.status === 429 ? t('errors.rateLimited') : t('onboarding.waitlistError'));
      setState('idle');
    }
  };

  if (state === 'done') {
    return (
      <DialogFrame title={t('onboarding.waitlistTitle', { city: name })} actions={[{ label: t('common.done'), onPress: onClose }]}>
        <Text tone="success" accessibilityLiveRegion="polite">
          {t('onboarding.waitlistDone')}
        </Text>
      </DialogFrame>
    );
  }
  return (
    <DialogFrame
      title={t('onboarding.waitlistTitle', { city: name })}
      body={t('onboarding.waitlistBody')}
      actions={[
        { label: t('onboarding.waitlistCta'), onPress: () => void submit(), loading: state === 'sending', testID: 'waitlist-submit' },
        { label: t('common.cancel'), onPress: onClose, variant: 'ghost' },
      ]}>
      <TextField
        label={t('onboarding.waitlistEmail')}
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          setError(null);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        error={error}
      />
    </DialogFrame>
  );
}
