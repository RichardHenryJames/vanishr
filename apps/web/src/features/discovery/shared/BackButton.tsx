'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransitionBack } from '@/components/motion/ViewTransition';
import { IconButton } from '@/components/ui/Button';
import { useT } from '@/i18n/client';

/** Back with the hero flying back into its card; a direct visit goes to `fallback`. */
export function BackButton({ fallback }: { fallback: string }) {
  const { t } = useT();
  const router = useRouter();
  const back = useTransitionBack();
  return (
    <IconButton variant="glass" label={t('common.back')} onClick={() => (window.history.length > 1 ? back() : router.push(fallback))}>
      <ArrowLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
    </IconButton>
  );
}
