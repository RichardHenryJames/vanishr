'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n/client';

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="press -ms-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-meta font-extrabold text-fg-2 hover:bg-sunken hover:text-fg">
      <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
      {children}
    </Link>
  );
}

export function LoadMore({ hasMore, loading, onMore }: { hasMore: boolean | undefined; loading: boolean; onMore: () => void }) {
  const { t } = useT();
  if (!hasMore) return null;
  return (
    <div className="mt-4 flex justify-center">
      <Button variant="secondary" loading={loading} loadingLabel={t('common.loading')} onClick={onMore}>
        {t('social.common.loadMore')}
      </Button>
    </div>
  );
}

export function RowsSkeleton({ rows = 4, height = 'h-20' }: { rows?: number; height?: string }) {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-2" role="status" aria-label={t('a11y.loadingContent')}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skeleton rounded-card ${height}`} />
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 6 }: { count?: number }) {
  const { t } = useT();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label={t('a11y.loadingContent')}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <div className="skeleton rounded-card" style={{ aspectRatio: 16 / 10 }} />
          <div className="skeleton mt-3 h-4 w-3/4" />
          <div className="skeleton mt-2 h-3.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}
