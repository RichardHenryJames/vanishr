'use client';

import Link from 'next/link';
import { useMeta } from '@/components/providers/MetaProvider';
import { LanguageToggle } from '@/components/shell/Toggles';
import { Logo } from '@/components/ui/Logo';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { cityLabel } from '../content/names';

export const LEGAL_LINKS = [
  { href: '/privacy', key: 'discovery.footer.privacy' },
  { href: '/terms', key: 'discovery.footer.terms' },
  { href: '/community-guidelines', key: 'discovery.footer.guidelines' },
  { href: '/child-safety', key: 'discovery.footer.childSafety' },
  { href: '/delete-account', key: 'discovery.footer.deleteAccount' },
  { href: '/support', key: 'discovery.footer.support' },
  { href: '/credits', key: 'discovery.footer.credits' },
] as const;

/** Internal links for people and search engines: cities, the main lists, and the trust and legal pages. */
export function SiteFooter({ className }: { className?: string }) {
  const { t, locale } = useI18n();
  const { city, cities } = useMeta();
  const link = 'inline-flex min-h-9 items-center rounded-xs text-secondary font-semibold text-fg-2 hover:text-fg hover:underline';
  const heading = 'mb-1 text-label text-fg-3';

  return (
    <footer className={cn('mt-6 border-t border-line pt-8', className)} aria-label={t('discovery.footer.label')}>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <Logo size={28} />
          <p className="mt-2 max-w-xs text-secondary text-fg-2">{t('discovery.footer.tagline')}</p>
        </div>
        <nav aria-label={t('discovery.footer.explore')}>
          <p className={heading}>{t('discovery.footer.explore')}</p>
          <ul>
            <li>
              <Link prefetch={false} href={`/${city.slug}/events`} className={link}>
                {t('discovery.footer.events')}
              </Link>
            </li>
            <li>
              <Link prefetch={false} href={`/${city.slug}/places`} className={link}>
                {t('discovery.footer.places')}
              </Link>
            </li>
            <li>
              <Link href="/map" className={link}>
                {t('discovery.footer.map')}
              </Link>
            </li>
            <li>
              <Link href="/search" className={link}>
                {t('discovery.footer.search')}
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label={t('discovery.footer.cities')}>
          <p className={heading}>{t('discovery.footer.cities')}</p>
          <ul>
            {cities
              .filter((c) => c.status === 'live')
              .map((c) => (
                <li key={c.id}>
                  <Link prefetch={false} href={`/${c.slug}`} className={link}>
                    {cityLabel(c, locale)}
                  </Link>
                </li>
              ))}
          </ul>
        </nav>
        <nav aria-label={t('discovery.footer.legal')}>
          <p className={heading}>{t('discovery.footer.legal')}</p>
          <ul>
            {LEGAL_LINKS.map((item) => (
              <li key={item.href}>
                <Link prefetch={false} href={item.href} className={link}>
                  {t(item.key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-caption text-fg-3">{t('discovery.footer.madeIn')}</p>
        <LanguageToggle />
      </div>
    </footer>
  );
}
