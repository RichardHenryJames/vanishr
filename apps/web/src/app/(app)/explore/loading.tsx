import { Skeleton } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="flex flex-col gap-4 md:gap-5" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-14 w-full !rounded-full" />
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-16 w-16 shrink-0 !rounded-[22px]" />
        ))}
      </div>
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} ratio={4 / 5} className="!rounded-[22px]" />
        ))}
      </div>
    </div>
  );
}
