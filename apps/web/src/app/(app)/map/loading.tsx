import { getI18n } from '@/i18n/server';

export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div role="status" className="skeleton fixed inset-x-0 top-16 bottom-[var(--irl-bottom-nav)] !rounded-none sm:bottom-0 sm:start-[72px] xl:start-[var(--irl-sidebar)]">
      <span className="sr-only">{t('discovery.map.loading')}</span>
    </div>
  );
}
