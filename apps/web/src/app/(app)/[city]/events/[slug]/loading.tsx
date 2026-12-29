import { Skeleton, SkeletonText } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-5xl" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <Skeleton className="-mx-4 aspect-[4/3] !rounded-none md:mx-0 md:aspect-[16/9] md:!rounded-xl" />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div className="pt-5">
          <Skeleton className="h-5 w-24 !rounded-full" />
          <Skeleton className="mt-3 h-9 w-3/4" />
          <Skeleton className="mt-6 h-40 w-full !rounded-card lg:hidden" />
          <SkeletonText lines={5} className="mt-8" />
          <Skeleton ratio={16 / 9} className="mt-8 !rounded-card" />
        </div>
        <div className="hidden pt-5 lg:block">
          <Skeleton className="h-56 !rounded-card" />
          <Skeleton className="mt-3 h-14" />
        </div>
      </div>
    </div>
  );
}
