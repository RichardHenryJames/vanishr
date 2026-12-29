import { Skeleton } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="flex flex-col gap-5" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-14 w-full !rounded-full" />
      <div className="flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-11 w-24 shrink-0 !rounded-full" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} ratio={4 / 5} className="!rounded-card" />
        ))}
      </div>
    </div>
  );
}
