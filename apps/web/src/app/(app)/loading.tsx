import { Skeleton } from '@/components/motion/Skeleton';
import { getI18n } from '@/i18n/server';

/** Shape of the home page while the feed loads: hero, then two rails. It cross-fades into the real content. */
export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div className="flex flex-col gap-8" role="status" aria-live="polite">
      <span className="sr-only">{t('a11y.loadingContent')}</span>
      <Skeleton className="-mx-4 aspect-[4/5] !rounded-none md:mx-0 md:aspect-[16/9] md:!rounded-xl" />
      {[0, 1].map((row) => (
        <div key={row}>
          <Skeleton className="mb-3 h-6 w-48" />
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="w-[78%] max-w-[320px] shrink-0 sm:w-[300px]">
                <Skeleton ratio={4 / 3} className="!rounded-card" />
                <Skeleton className="mt-3 h-4 w-3/4" />
                <Skeleton className="mt-2 h-3.5 w-1/2" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
