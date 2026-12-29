import { Skeleton } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">{t('discovery.search.searching')}</span>
      <Skeleton className="h-14 w-full !rounded-full" />
      <div className="flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-10 w-24 shrink-0 !rounded-full" />
        ))}
      </div>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28 w-full !rounded-card" />
      ))}
    </div>
  );
}
