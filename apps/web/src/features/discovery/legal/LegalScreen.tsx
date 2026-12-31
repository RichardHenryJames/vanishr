'use client';

import { ArrowLeft, LifeBuoy } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LinkButton } from '@/components/ui/Button';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { LEGAL_LINKS, SiteFooter } from '../shared/SiteFooter';
import { MarkdownView } from './MarkdownView';
import { plainText, type Block } from './markdown';

/** One trust or legal page: related pages, a table of contents for the long ones and the text itself (plus any extra content). */
export function LegalScreen({ slug, blocks, children }: { slug: string; blocks: Block[]; children?: ReactNode }) {
  const { t } = useI18n();
  const sections = blocks.filter((b): b is Extract<Block, { type: 'heading' }> => b.type === 'heading' && b.level === 2);
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={t('discovery.legal.related')} className="no-scrollbar -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ul className="flex gap-2">
          {LEGAL_LINKS.map((item) => {
            const active = item.href === `/${slug}`;
            return (
              <li key={item.href} className="shrink-0">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn('press inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-meta font-extrabold', active ? 'bg-accent text-on-accent' : 'bg-raised shadow-card hover:bg-sunken')}
                >
                  {t(item.key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={cn('lg:grid lg:gap-10', sections.length > 3 && 'lg:grid-cols-[14rem_minmax(0,1fr)]')}>
        {sections.length > 3 ? (
          <aside className="mb-6 lg:mb-0">
            <details className="rounded-card bg-raised p-4 shadow-card lg:sticky lg:top-6 lg:hidden">
              <summary className="min-h-9 cursor-pointer text-meta font-extrabold">{t('discovery.legal.contents')}</summary>
              <Toc sections={sections} />
            </details>
            <nav aria-label={t('discovery.legal.contents')} className="sticky top-6 hidden lg:block">
              <p className="mb-2 text-label text-fg-3">{t('discovery.legal.contents')}</p>
              <Toc sections={sections} />
            </nav>
          </aside>
        ) : null}
        <article className="reveal min-w-0 max-w-3xl">
          <MarkdownView blocks={blocks} />
          {children}
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="/" variant="secondary" leading={<ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />}>
              {t('discovery.legal.back')}
            </LinkButton>
            {slug !== 'support' ? (
              <LinkButton href="/support" variant="ghost" leading={<LifeBuoy size={16} aria-hidden="true" />}>
                {t('discovery.footer.support')}
              </LinkButton>
            ) : null}
          </div>
        </article>
      </div>
      <SiteFooter />
    </div>
  );
}

function Toc({ sections }: { sections: Extract<Block, { type: 'heading' }>[] }) {
  return (
    <ul className="mt-2 flex flex-col lg:mt-0">
      {sections.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="flex min-h-9 items-center rounded-xs text-secondary font-semibold text-fg-2 hover:text-fg hover:underline">
            {plainText(s.text)}
          </a>
        </li>
      ))}
    </ul>
  );
}
