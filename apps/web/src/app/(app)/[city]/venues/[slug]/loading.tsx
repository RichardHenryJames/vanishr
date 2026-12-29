import { Skeleton, SkeletonText } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-5xl" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <Skeleton className="-mx-4 aspect-[4/3] !rounded-none md:mx-0 md:aspect-[21/9] md:!rounded-xl" />
      <div className="pt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div>
          <Skeleton className="h-5 w-24 !rounded-full" />
          <Skeleton className="mt-3 h-9 w-2/3" />
          <SkeletonText lines={2} className="mt-4" />
          <Skeleton className="mt-8 h-80 !rounded-xl" />
        </div>
        <Skeleton ratio={1} className="mt-8 hidden !rounded-card lg:block" />
      </div>
    </div>
  );
}
