'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useT } from '@/i18n/client';
import { Button } from './Button';

/** Re-runs the server render of the current page. Used by server-rendered error states. */
export function RetryButton() {
  const router = useRouter();
  const { t } = useT();
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" loading={pending} loadingLabel={t('common.loading')} onClick={() => start(() => router.refresh())} leading={<RefreshCw size={18} aria-hidden="true" />}>
      {t('common.retry')}
    </Button>
  );
}
