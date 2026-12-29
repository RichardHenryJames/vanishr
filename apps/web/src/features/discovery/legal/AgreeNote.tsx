'use client';

import Link from 'next/link';
import { Fragment } from 'react';
import { useT } from '@/i18n/client';

/** "By continuing you agree to the Terms and Privacy Policy", with the links wherever each language puts them. */
export function AgreeNote() {
  const { t } = useT();
  const parts = t('discovery.legal.agree').split(/(\{terms\}|\{privacy\})/);
  const link = 'font-bold underline decoration-line-strong underline-offset-2 hover:decoration-fg';
  return (
    <p className="text-caption text-fg-2">
      {parts.map((part, i) => {
        if (part === '{terms}')
          return (
            <Link key={i} href="/terms" className={link}>
              {t('discovery.footer.terms')}
            </Link>
          );
        if (part === '{privacy}')
          return (
            <Link key={i} href="/privacy" className={link}>
              {t('discovery.footer.privacy')}
            </Link>
          );
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </p>
  );
}
