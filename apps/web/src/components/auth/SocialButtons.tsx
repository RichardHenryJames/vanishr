'use client';

import { useEffect, useRef } from 'react';
import { useT } from '@/i18n/client';
import { useConfig } from '@/lib/config';

type Callback = (credential: string) => void;

interface GoogleId {
  initialize: (config: { client_id: string; callback: (r: { credential?: string }) => void; ux_mode?: 'popup' }) => void;
  renderButton: (el: HTMLElement, options: { type: 'standard'; theme: 'outline' | 'filled_black'; size: 'large'; text: 'continue_with'; shape: 'rectangular'; width: number; logo_alignment: 'left' }) => void;
}
interface AppleAuth {
  init: (config: { clientId: string; scope: string; redirectURI: string; usePopup: boolean }) => void;
  signIn: () => Promise<{ authorization: { id_token: string }; user?: { name?: { firstName?: string; lastName?: string } } }>;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
    AppleID?: { auth: AppleAuth };
  }
}

const loaded = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const hit = loaded.get(src);
  if (hit) return hit;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loaded.delete(src);
      reject(new Error('script'));
    };
    document.head.appendChild(script);
  });
  loaded.set(src, promise);
  return promise;
}

/**
 * Google Identity Services. The script is fetched only when a client id is configured and the sign-in form is on screen; the
 * official button is rendered by Google, and its ID token goes to the BFF. While the 18+ box is unticked a transparent cover
 * intercepts the tap and explains why, so no token is ever sent for someone who did not confirm.
 */
export function GoogleButton({ onToken, adultConfirmed, onNeedAdult, onError }: { onToken: Callback; adultConfirmed: boolean; onNeedAdult: () => void; onError: () => void }) {
  const { googleClientId } = useConfig();
  const { t } = useT();
  const host = useRef<HTMLDivElement>(null);
  // Callers pass inline callbacks; keeping them in refs stops the Google button from being re-rendered on every keystroke.
  const handler = useRef(onToken);
  const failed = useRef(onError);
  useEffect(() => {
    handler.current = onToken;
    failed.current = onError;
  }, [onToken, onError]);

  useEffect(() => {
    if (!googleClientId || !host.current) return;
    let cancelled = false;
    loadScript('https://accounts.google.com/gsi/client')
      .then(() => {
        if (cancelled || !host.current || !window.google) return;
        window.google.accounts.id.initialize({ client_id: googleClientId, callback: (r) => r.credential && handler.current(r.credential) });
        const width = Math.min(400, Math.max(240, host.current.clientWidth));
        window.google.accounts.id.renderButton(host.current, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width, logo_alignment: 'left' });
      })
      .catch(() => !cancelled && failed.current());
    return () => {
      cancelled = true;
    };
  }, [googleClientId]);

  if (!googleClientId) return null;
  return (
    <div className="relative min-h-11 w-full" aria-label={t('auth.continueGoogle')}>
      <div ref={host} className="flex min-h-11 w-full justify-center" />
      {!adultConfirmed ? <button type="button" aria-label={t('auth.continueGoogle')} onClick={onNeedAdult} className="absolute inset-0 rounded-control" /> : null}
    </div>
  );
}

/** Sign in with Apple JS, loaded on tap. Shown only when an Apple client id is configured. */
export function AppleButton({ onToken, adultConfirmed, onNeedAdult, onError }: { onToken: (token: string, fullName?: string) => void; adultConfirmed: boolean; onNeedAdult: () => void; onError: () => void }) {
  const { appleClientId } = useConfig();
  const { t } = useT();
  if (!appleClientId) return null;

  const start = async () => {
    if (!adultConfirmed) return onNeedAdult();
    try {
      await loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
      if (!window.AppleID) throw new Error('apple');
      window.AppleID.auth.init({ clientId: appleClientId, scope: 'name email', redirectURI: window.location.origin, usePopup: true });
      const result = await window.AppleID.auth.signIn();
      const name = [result.user?.name?.firstName, result.user?.name?.lastName].filter(Boolean).join(' ') || undefined;
      onToken(result.authorization.id_token, name);
    } catch {
      onError();
    }
  };

  return (
    <button type="button" onClick={start} className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-inverse text-button font-bold text-inverse-fg">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M16.4 12.6c0-2.5 2-3.7 2.1-3.8-1.2-1.7-3-1.9-3.6-1.9-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.8-1.7 0-3.3 1-4.1 2.5-1.8 3.1-.5 7.600 1.200 10.100.8 1.200 1.800 2.600 3.100 2.500 1.200 0 1.700-.8 3.200-.8s1.900.8 3.200.8c1.300 0 2.200-1.200 3-2.400.9-1.400 1.300-2.700 1.300-2.800-.1 0-2.300-.9-2.300-3.300zM14 5.200c.7-.8 1.100-1.900 1-3-1 0-2.100.7-2.800 1.500-.6.700-1.200 1.800-1 2.900 1.100.1 2.200-.6 2.800-1.400z" />
      </svg>
      {t('auth.continueApple')}
    </button>
  );
}
