'use client';

import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useT } from '@/i18n/client';

export function OfflineContent() {
  const { t } = useT();
  return (
    <EmptyState
      art="offline"
      title={t('offline.title')}
      body={t('offline.body')}
      action={
        <Button variant="secondary" onClick={() => window.location.reload()} leading={<RefreshCw size={18} aria-hidden="true" />}>
          {t('offline.retry')}
        </Button>
      }
    />
  );
}
