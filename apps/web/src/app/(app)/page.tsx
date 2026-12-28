import type { Metadata } from 'next';
import { HomeFeedView } from '@/components/home/HomeFeedView';
import { ErrorState } from '@/components/ui/EmptyState';
import { RetryButton } from '@/components/ui/RetryButton';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';
import { getCity } from '@/lib/city';
import { getSession } from '@/lib/session/server';

export async function generateMetadata(): Promise<Metadata> {
  const [{ t }, city] = await Promise.all([getI18n(), getCity()]);
  return { title: { absolute: `${t('app.name')}: ${t('home.heroTitle', { city: city.name })}` }, alternates: { canonical: '/' } };
}

export default async function HomePage() {
  const [city, { locale }, session] = await Promise.all([getCity(), getI18n(), getSession()]);
  const feed = await load(() => serverApi({ token: session?.accessToken, lang: locale, revalidate: 60, tags: [`home-${city.slug}`] }).home(city.slug));
  if (!feed.ok) return <ErrorState offline={feed.unavailable} action={<RetryButton />} />;
  return <HomeFeedView initial={feed.data} />;
}
