import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { light, dark } from '@irl/shared/tokens';
import { Providers } from '@/components/providers/Providers';
import { dictionaryFor, getI18n } from '@/i18n/server';
import { getCity, getMeta } from '@/lib/city';
import { COOKIE, isThemePreference } from '@/lib/cookies';
import { serverEnv } from '@/lib/env';
import { devanagari, manrope } from '@/lib/fonts';
import { getSession, hasSessionHint } from '@/lib/session/server';
import { tokensCss } from '@/lib/tokens-css';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: light.background },
    { media: '(prefers-color-scheme: dark)', color: dark.background },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  const site = serverEnv().siteUrl;
  const title = `${t('app.name')}: ${t('app.tagline')}`;
  return {
    metadataBase: new URL(site),
    title: { default: title, template: `%s · ${t('app.name')}` },
    description: t('app.description'),
    applicationName: t('app.name'),
    icons: {
      icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: '48x48' }],
      apple: '/apple-touch-icon-180.png',
    },
    openGraph: {
      type: 'website',
      siteName: t('app.name'),
      title,
      description: t('app.description'),
      images: [{ url: '/brand/social/og-default-ivory-1200x630.png', width: 1200, height: 630, alt: t('app.name') }],
    },
    twitter: { card: 'summary_large_image', title, description: t('app.description'), images: ['/brand/social/og-default-ivory-1200x630.png'] },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ locale }, { meta, degraded }, city, session, hint, jar] = await Promise.all([getI18n(), getMeta(), getCity(), getSession(), hasSessionHint(), cookies()]);
  const env = serverEnv();
  const themeCookie = jar.get(COOKIE.theme)?.value;
  const theme = isThemePreference(themeCookie) ? themeCookie : 'system';

  return (
    <html lang={locale} data-theme={theme === 'system' ? undefined : theme} className={`${manrope.variable} ${devanagari.variable}`} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: tokensCss() }} />
      </head>
      <body>
        <Providers
          config={{ apiUrl: env.apiUrl, siteUrl: env.siteUrl, googleClientId: env.googleClientId, appleClientId: env.appleClientId, mapStyleUrl: env.mapStyleUrl }}
          locale={locale}
          dictionary={dictionaryFor(locale)}
          meta={meta}
          metaDegraded={degraded}
          citySlug={city.slug}
          user={session?.user ?? null}
          sessionHint={hint}
          theme={theme}
        >
          {children}
        </Providers>
      </body>
    </html>
  );
}
