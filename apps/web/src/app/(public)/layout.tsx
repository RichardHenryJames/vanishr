import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/ui/Logo';
import { getI18n } from '@/i18n/server';

/** Frame for pages that stand alone (sign-in, onboarding, offline): the logo, then the content, no navigation. */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const { t } = await getI18n();
  return (
    <div className="relative isolate min-h-dvh overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 start-1/2 -z-10 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-accent-soft opacity-80 blur-3xl" style={{ animation: 'drift 18s ease-in-out infinite' }} />
      <header className="mx-auto flex h-16 max-w-5xl items-center px-4 md:px-6">
        <Link href="/" aria-label={t('nav.logoLabel')} className="press inline-flex min-h-11 items-center">
          <Logo size={32} />
        </Link>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4 outline-none md:px-6">
        {children}
      </main>
    </div>
  );
}
