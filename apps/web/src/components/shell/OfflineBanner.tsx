'use client';

import { WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useT } from '@/i18n/client';

const subscribe = (fn: () => void) => {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
};

/** Slim banner that appears when the browser reports no connection. */
export function OfflineBanner() {
  const { t } = useT();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div role="status" className="fade-in flex items-center justify-center gap-2 bg-inverse px-4 py-2 text-secondary font-bold text-inverse-fg">
      <WifiOff size={16} aria-hidden="true" />
      {t('offline.title')}
    </div>
  );
}
