'use client';

import { EmptyState } from './EmptyState';
import { LinkButton } from './Button';
import { useT } from '@/i18n/client';

export function NotFoundState() {
  const { t } = useT();
  return <EmptyState art="no-results" title={t('states.notFoundTitle')} body={t('states.notFoundBody')} action={<LinkButton href="/">{t('states.goHome')}</LinkButton>} />;
}
