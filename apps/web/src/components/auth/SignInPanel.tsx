'use client';

import { ApiError } from '@irl/shared';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useSession } from '@/components/providers/SessionProvider';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, isValidEmail, OtpInput, TextInput } from '@/components/ui/Form';
import { useT } from '@/i18n/client';
import { useConfig } from '@/lib/config';
import { getReferral, isValidReferral } from '@/lib/referral';
import { safeNext } from '@/lib/redirect';
import { bff } from '@/lib/session/client';
import type { SessionPayload } from '@/lib/session/types';
import { AppleButton, GoogleButton } from './SocialButtons';
import { AgreeNote } from '@/features/discovery/legal/AgreeNote';

interface SignInPanelProps {
  /** Where to go after signing in (same-origin path). */
  next?: string;
  /** Plain-language reason shown under the title ("Sign in to create events"). */
  reason?: string;
  referral?: string;
  /** In a modal the page stays where it is; on the sign-in page the visitor is sent on. */
  variant?: 'page' | 'modal';
  onDone?: () => void;
}

const RESEND_SECONDS = 30;
const noSubscription = () => () => undefined;

/** Email one-time code in two steps, plus Google and Apple when configured, with the 18+ confirmation and `?ref=` referral. */
export function SignInPanel({ next, reason, referral, variant = 'page', onDone }: SignInPanelProps) {
  const { t } = useT();
  const router = useRouter();
  const { googleClientId, appleClientId } = useConfig();
  const { completeSignIn } = useSession();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [adultError, setAdultError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  // `?ref=` on this page wins, else the code remembered for this tab by the landing page.
  const remembered = useSyncExternalStore(noSubscription, getReferral, () => null);
  const referralCode = isValidReferral(referral) ? referral : remembered;

  useEffect(() => {
    if (step !== 'code') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [step]);

  const messageFor = useCallback(
    (error: unknown, fallback: 'genericError' | 'invalidCode') => {
      if (error instanceof ApiError) {
        if (error.status === 429 || error.code === 'rate_limited') return t('auth.rateLimited');
        if (fallback === 'invalidCode' && (error.code === 'validation_failed' || error.status === 400 || error.status === 401)) return t('auth.invalidCode');
        if (error.code === 'validation_failed' && adult === false) return t('auth.adultRequired');
      }
      return t(`auth.${fallback}`);
    },
    [adult, t],
  );

  const finish = useCallback(
    (payload: SessionPayload) => {
      completeSignIn(payload);
      const needsOnboarding = payload.user ? !payload.user.onboardingDone : false;
      const target = safeNext(next, '/');
      if (needsOnboarding) router.push(`/onboarding?next=${encodeURIComponent(target)}`);
      else if (variant === 'page') router.push(target);
      onDone?.();
    },
    [completeSignIn, next, onDone, router, variant],
  );

  const sendCode = async (event?: FormEvent) => {
    event?.preventDefault();
    setFormError(null);
    const trimmed = email.trim();
    let ok = true;
    if (!isValidEmail(trimmed)) {
      setEmailError(t('auth.invalidEmail'));
      ok = false;
    } else setEmailError(null);
    if (!adult) {
      setAdultError(t('auth.adultRequired'));
      ok = false;
    } else setAdultError(null);
    if (!ok) return;
    setBusy(true);
    try {
      await bff<void>('/email/start', { email: trimmed });
      setStep('code');
      setCode('');
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
      setNow(Date.now());
    } catch (error) {
      setFormError(messageFor(error, 'genericError'));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setFormError(null);
    setBusy(true);
    try {
      const payload = await bff<SessionPayload>('/email/verify', { email: email.trim(), code: value, adultConfirmed: true, ...(referralCode ? { referralCode } : {}) });
      finish(payload);
    } catch (error) {
      setFormError(messageFor(error, 'invalidCode'));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const social = async (path: '/google' | '/apple', body: Record<string, unknown>) => {
    setFormError(null);
    setBusy(true);
    try {
      finish(await bff<SessionPayload>(path, { ...body, adultConfirmed: true, ...(referralCode ? { referralCode } : {}) }));
    } catch (error) {
      setFormError(messageFor(error, 'genericError'));
    } finally {
      setBusy(false);
    }
  };

  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const hasSocial = Boolean(googleClientId || appleClientId);

  return (
    <div className="w-full">
      {variant === 'page' ? <h1 className="text-headline">{t('auth.title')}</h1> : null}
      <p className={variant === 'page' ? 'mt-2 text-body text-fg-2' : 'text-body text-fg-2'}>{reason ?? t('auth.subtitle')}</p>
      {referralCode ? <p className="mt-3 rounded-control bg-accent-soft px-3 py-2 text-secondary font-semibold">{t('auth.referral', { code: referralCode })}</p> : null}

      {step === 'email' ? (
        <form onSubmit={sendCode} className="mt-6 flex flex-col gap-4" noValidate>
          {hasSocial ? (
            <>
              <div className="flex flex-col gap-3">
                <GoogleButton adultConfirmed={adult} onNeedAdult={() => setAdultError(t('auth.adultRequired'))} onError={() => setFormError(t('auth.googleFailed'))} onToken={(idToken) => void social('/google', { idToken })} />
                <AppleButton adultConfirmed={adult} onNeedAdult={() => setAdultError(t('auth.adultRequired'))} onError={() => setFormError(t('auth.googleFailed'))} onToken={(identityToken, fullName) => void social('/apple', { identityToken, fullName })} />
              </div>
              <div className="flex items-center gap-3 text-caption font-bold text-fg-3" aria-hidden="true">
                <span className="h-px flex-1 bg-line" />
                {t('auth.orEmail')}
                <span className="h-px flex-1 bg-line" />
              </div>
            </>
          ) : null}
          <Field label={t('auth.emailLabel')} error={emailError} required>
            <TextInput type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={t('auth.emailPlaceholder')} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Checkbox checked={adult} onCheckedChange={(v) => { setAdult(v); if (v) setAdultError(null); }} error={adultError}>
            {t('auth.adultLabel')}
          </Checkbox>
          {formError ? <p role="alert" className="text-secondary font-bold text-danger">{formError}</p> : null}
          <Button type="submit" size="lg" full loading={busy} loadingLabel={t('auth.sending')}>
            {t('auth.sendCode')}
          </Button>
          <p className="text-caption text-fg-2">{t('auth.newHere')} {t('auth.privacyNote')}</p>
          <AgreeNote />
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void verify(code); }} className="mt-6 flex flex-col gap-4" noValidate>
          <p className="text-body" role="status">{t('auth.codeSentTo', { email: email.trim() })}</p>
          <OtpInput value={code} onChange={setCode} label={t('auth.codeLabel')} error={Boolean(formError)} disabled={busy} onComplete={(v) => void verify(v)} />
          {formError ? <p role="alert" className="text-secondary font-bold text-danger">{formError}</p> : null}
          <Button type="submit" size="lg" full loading={busy} loadingLabel={t('auth.verifying')} disabled={code.length !== 6}>
            {t('auth.verify')}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => { setStep('email'); setFormError(null); }}>{t('auth.changeEmail')}</Button>
            <Button variant="ghost" size="sm" disabled={secondsLeft > 0 || busy} onClick={() => void sendCode()}>
              {secondsLeft > 0 ? t('auth.resendIn', { seconds: secondsLeft }) : t('auth.resend')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
