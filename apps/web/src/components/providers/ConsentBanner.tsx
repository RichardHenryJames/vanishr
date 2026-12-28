'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n/client';
import { flush, getConsent, setConsent, subscribeConsent, track } from '@/lib/analytics';
import { captureReferral } from '@/lib/referral';

/** Asks once, quietly, whether anonymous usage statistics are allowed. Nothing is recorded before "Allow". */
export function ConsentBanner() {
  const { t } = useT();
  const consent = useSyncExternalStore(subscribeConsent, getConsent, () => 'granted');

  useEffect(() => {
    if (consent === 'granted') {
      track('app_open', { props: { surface: 'web' } });
      return () => void flush();
    }
  }, [consent]);

  useEffect(() => {
    captureReferral(window.location.search);
  }, []);

  if (consent !== null) return null;
  return (
    <aside role="region" aria-label={t('consent.title')} className="toast-in fixed inset-x-3 z-50 mx-auto max-w-md rounded-card bg-inverse p-4 text-inverse-fg shadow-raised bottom-[calc(var(--irl-bottom-nav)+env(safe-area-inset-bottom)+12px)] sm:bottom-4 sm:start-auto sm:end-4 sm:mx-0">
      <p className="text-body font-extrabold">{t('consent.title')}</p>
      <p className="mt-1 text-secondary opacity-80">{t('consent.body')}</p>
      <div className="mt-3 flex gap-2">
        <Button size="md" onClick={() => setConsent('granted')}>
          {t('consent.accept')}
        </Button>
        <Button size="md" variant="ghost" className="!text-inverse-fg hover:!bg-fg/10" onClick={() => setConsent('denied')}>
          {t('consent.decline')}
        </Button>
      </div>
    </aside>
  );
}
