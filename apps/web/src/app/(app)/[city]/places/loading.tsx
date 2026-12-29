import { Skeleton } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="flex flex-col gap-5" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <div className="flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-11 w-28 shrink-0 !rounded-full" />
        ))}
      </div>
      <Skeleton className="h-22 w-full !rounded-card" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} ratio={3 / 4} className="!rounded-card" />
        ))}
      </div>
    </div>
  );
}
