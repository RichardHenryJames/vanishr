import type { Metadata } from 'next';
import { ErrorState } from '@/components/ui/EmptyState';
import { JsonLd } from '@/components/ui/JsonLd';
import { RetryButton } from '@/components/ui/RetryButton';
import { cityLabel } from '@/features/discovery/content/names';
import { HomeScreen } from '@/features/discovery/home/HomeScreen';
import { websiteLd } from '@/features/discovery/seo';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity } from '@/lib/city';
import { serverEnv } from '@/lib/env';
import { freshVariant } from '@/lib/fresh';
import { organizationLd } from '@/lib/seo';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const [{ t, locale }, city] = await Promise.all([getI18n(), getCity()]);
  return { title: { absolute: `${t('app.name')}: ${t('home.heroTitle', { city: cityLabel(city, locale) })}` }, alternates: { canonical: '/' } };
}

export default async function HomePage() {
  const [city, { locale }, session] = await Promise.all([getCity(), getI18n(), getSession()]);
  const variant = freshVariant();
  const feed = await load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 60, tags: [`home-${city.slug}`] }).home(city.slug, undefined, variant));
  if (!feed.ok) return <ErrorState offline={feed.unavailable} action={<RetryButton />} />;
  const site = serverEnv().siteUrl;
  return (
    <>
      <JsonLd data={[organizationLd(site), websiteLd(site)]} />
      <HomeScreen key={city.slug} initial={feed.data} variant="home" rotation={variant} />
    </>
  );
}
