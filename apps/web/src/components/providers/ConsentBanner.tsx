'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n/client';
import { flush, getConsent, setConsent, subscribeConsent, track } from '@/lib/analytics';
import { captureReferral } from '@/lib/referral';

/** Asks once, quietly, whether anonymous usage statistics are allowed. Nothing is recorded before "Allow". */
export function ConsentBanner() {
  const { t } = useT();
  const consent = useSyncExternalStore(subscribeConsent, getConsent, () => 'granted');
  // Let people see the page first: ask after a moment, or once they start scrolling.
  const [due, setDue] = useState(false);

  useEffect(() => {
    if (consent !== null) return;
    const show = () => setDue(true);
    const onScroll = () => {
      if (window.scrollY > 500) show();
    };
    const timer = window.setTimeout(show, 10_000);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [consent]);

  useEffect(() => {
    if (consent === 'granted') {
      track('app_open', { props: { surface: 'web' } });
      return () => void flush();
    }
  }, [consent]);

  useEffect(() => {
    captureReferral(window.location.search);
  }, []);

  if (consent !== null || !due) return null;
  // Below the header, where it can never cover the bottom bar, an event's "I'm going" or a form's submit button.
  return (
    <aside role="region" aria-label={t('consent.title')} className="toast-in fixed inset-x-3 top-[4.5rem] z-50 mx-auto flex max-w-lg items-center gap-2 rounded-card bg-inverse py-2 pe-2 ps-4 text-inverse-fg shadow-raised sm:start-auto sm:end-4 sm:mx-0">
      <p className="min-w-0 flex-1 text-caption">{t('consent.body')}</p>
      <div className="flex shrink-0 items-center gap-1">
        <Button size="md" variant="ghost" className="!min-h-10 !px-2.5 !text-inverse-fg hover:!bg-fg/10" onClick={() => setConsent('denied')}>
          {t('consent.decline')}
        </Button>
        <Button size="md" className="!min-h-10 !px-3.5" onClick={() => setConsent('granted')}>
          {t('consent.accept')}
        </Button>
      </div>
    </aside>
  );
}
