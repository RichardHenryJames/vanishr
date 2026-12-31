import { Skeleton } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

/** Shape of the home page while the feed loads: heading, chips, one large photo card, categories and tickets. */
export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="flex flex-col gap-5 md:gap-6" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <div>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-2 h-8 w-64" />
        <div className="mt-3 flex gap-2 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-24 shrink-0 !rounded-full" />
          ))}
        </div>
      </div>
      <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:mx-0 md:px-0">
        <Skeleton className="aspect-[4/5] w-[86%] max-w-sm shrink-0 !rounded-[22px] md:aspect-auto md:h-[440px] md:w-1/2 md:max-w-none" />
        <Skeleton className="aspect-[4/5] w-[86%] max-w-sm shrink-0 !rounded-[22px] md:aspect-auto md:h-[440px] md:w-1/2 md:max-w-none" />
      </div>
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-16 w-16 shrink-0 !rounded-[22px]" />
        ))}
      </div>
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-24 w-full !rounded-[20px]" />
      ))}
    </div>
  );
}
