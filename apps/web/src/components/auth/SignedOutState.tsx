'use client';

import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useT } from '@/i18n/client';
import { signInHref } from '@/lib/redirect';

/** What a signed-out visitor sees on an account page: what lives there and one button to get in. */
export function SignedOutState({ next, reason }: { next: string; reason: 'activity' | 'profile' | 'create' }) {
  const { t } = useT();
  const body = reason === 'activity' ? t('auth.reasonActivity') : reason === 'profile' ? t('auth.reasonProfile') : t('auth.reasonCreate');
  return (
    <EmptyState
      art="sign-in-required"
      title={t('states.signInTitle')}
      body={body}
      action={
        <LinkButton href={signInHref(next, reason)} size="lg">
          {t('nav.signIn')}
        </LinkButton>
      }
    />
  );
}
